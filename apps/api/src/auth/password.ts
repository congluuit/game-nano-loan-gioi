// Đăng ký và đăng nhập bằng tên tài khoản + mật khẩu. Hợp đồng ở @nxt/core net-account.ts (PasswordBody).
// Lưu ở bảng account của better-auth: providerId 'username', accountId là tên chữ thường, cột password là chuỗi băm. Chỉ mục
// duy nhất (providerId, accountId) giữ tên không trùng, (userId, providerId) giữ mỗi người chơi một tên (migrations/0007_oauth.sql).
// Không bật emailAndPassword của better-auth: nó bắt email, còn game chỉ cần tên. Phiên vẫn là phiên better-auth như khách, OAuth.
// Băm PBKDF2-SHA256 100.000 vòng qua WebCrypto (trần số vòng của Workers), muối 16 byte. Chặn dò mật khẩu bằng RL_AUTH theo IP
// (middleware/ratelimit.ts gắn cho cả /v1/auth/*). đăng nhập thêm xô RL_AUTH theo tên tài khoản (khóa login:<tên>)
// để một tài khoản không bị dò từ nhiều IP.
import { Hono } from 'hono';
import type { Context } from 'hono';
import { normalizeUsername, passwordError, usernameError } from '@nxt/core';
import { onlineRateLimit } from '@nxt/data';
import type { PasswordAuthResponse, PasswordErrorCode } from '@nxt/core';
import type { AppEnv, Env } from '../env';
import { getAuth } from './auth';
import { base64urlDecode, base64urlEncode } from './device';
import { createSessionFor, currentSession } from './session';

export const PASSWORD_PROVIDER = 'username';
const ITERATIONS = 100_000;
const HASH_PREFIX = 'pbkdf2-sha256';

class PasswordError extends Error {
  constructor(readonly code: PasswordErrorCode, message: string, readonly status: 400 | 401 | 409 = 400) {
    super(message);
  }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `${HASH_PREFIX}$${ITERATIONS}$${base64urlEncode(salt)}$${base64urlEncode(hash)}`;
}

/** So chuỗi băm. stored null vẫn băm một lần với muối giả để thời gian trả lời không lộ tên có tồn tại hay không. */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const parts = (stored ?? '').split('$');
  const ok = parts.length === 4 && parts[0] === HASH_PREFIX && Number(parts[1]) > 0 && Number(parts[1]) <= ITERATIONS;
  const salt = ok ? base64urlDecode(parts[2]!) : new Uint8Array(16);
  const got = await derive(password, salt, ok ? Number(parts[1]) : ITERATIONS);
  if (!ok) return false;
  const want = base64urlDecode(parts[3]!);
  if (want.length !== got.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i]! ^ want[i]!;
  return diff === 0;
}

/** Tên tài khoản của người chơi, null là chưa đặt. routes/account.ts dùng cho AccountResponse.username. */
export async function usernameOf(db: D1Database, userId: string): Promise<string | null> {
  const row = await db
    .prepare('select "accountId" from "account" where "userId" = ? and "providerId" = ?')
    .bind(userId, PASSWORD_PROVIDER)
    .first<{ accountId: string }>();
  return row?.accountId ?? null;
}

/** Người chơi chưa có cách đăng nhập nào ngoài thiết bị khách (không dòng account nào). */
async function isPureGuest(db: D1Database, userId: string): Promise<boolean> {
  const row = await db.prepare('select count(*) as n from "account" where "userId" = ?').bind(userId).first<{ n: number }>();
  return Number(row?.n ?? 0) === 0;
}

/** Ghi tên vào người chơi. false khi vấp chỉ mục duy nhất (tên đã có người dùng, hoặc người chơi đã có tên). */
async function insertLogin(db: D1Database, userId: string, username: string, hash: string): Promise<boolean> {
  const at = new Date().toISOString();
  try {
    await db.batch([
      db
        .prepare(
          `insert into "account" ("id", "accountId", "providerId", "userId", "password", "providerName", "createdAt", "updatedAt")
           values (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(crypto.randomUUID(), username, PASSWORD_PROVIDER, userId, hash, username, at, at),
      db.prepare('update "user" set "isGuest" = 0, "updatedAt" = ? where "id" = ?').bind(at, userId),
    ]);
    return true;
  } catch (err) {
    if (/UNIQUE constraint failed/i.test(String((err as Error)?.message ?? err))) return false;
    throw err;
  }
}

async function createUser(env: Env, username: string): Promise<string> {
  const ctx = await getAuth(env).$context;
  const user = await ctx.internalAdapter.createUser(
    { name: username, email: `pw-${crypto.randomUUID()}@user.nxt.invalid`, emailVerified: false, isGuest: false },
    { method: 'password' } as never,
  );
  return user.id;
}

async function readBody(c: Context<AppEnv>): Promise<{ username: string; password: string }> {
  let v: unknown;
  try {
    v = await c.req.json();
  } catch {
    throw new PasswordError('bad_request', 'Thân yêu cầu sai');
  }
  const b = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  if (typeof b.username !== 'string' || typeof b.password !== 'string') throw new PasswordError('bad_request', 'Thiếu tên hoặc mật khẩu');
  if (b.username.length > 100 || b.password.length > 200) throw new PasswordError('bad_request', 'Tên hoặc mật khẩu quá dài');
  return { username: normalizeUsername(b.username), password: b.password };
}

function guard(handler: (c: Context<AppEnv>) => Promise<Response>) {
  return async (c: Context<AppEnv>) => {
    try {
      return await handler(c);
    } catch (err) {
      if (err instanceof PasswordError) return c.json({ error: err.message, code: err.code }, err.status);
      throw err;
    }
  };
}

const taken = () => new PasswordError('username_taken', 'Tên tài khoản đã có người dùng', 409);

export const passwordRoutes = new Hono<AppEnv>();

passwordRoutes.post(
  '/password/register',
  guard(async c => {
    const { username, password } = await readBody(c);
    const uErr = usernameError(username);
    if (uErr) throw new PasswordError('bad_username', uErr);
    const pErr = passwordError(password);
    if (pErr) throw new PasswordError('bad_password', pErr);
    const db = c.env.DB;
    const current = await currentSession(c);
    const hash = await hashPassword(password);

    // Khách đang chơi: gắn tên vào chính tài khoản đó để giữ tiến độ.
    if (current && (await isPureGuest(db, current.playerId))) {
      if (!(await insertLogin(db, current.playerId, username, hash))) throw taken();
      const out: PasswordAuthResponse = { ...current, username, switched: false };
      return c.json(out);
    }

    const exists = await db
      .prepare('select 1 as x from "account" where "providerId" = ? and "accountId" = ?')
      .bind(PASSWORD_PROVIDER, username)
      .first();
    if (exists) throw taken();
    const userId = await createUser(c.env, username);
    if (!(await insertLogin(db, userId, username, hash))) {
      const ctx = await getAuth(c.env).$context;
      await ctx.internalAdapter.deleteUser(userId);
      throw taken();
    }
    const s = await createSessionFor(c.env, userId);
    const out: PasswordAuthResponse = { token: s.token, expiresAt: s.expiresAt, playerId: userId, username, switched: true };
    return c.json(out);
  }),
);

passwordRoutes.post(
  '/password/login',
  guard(async c => {
    const { username, password } = await readBody(c);
    const rl = c.env.RL_AUTH as RateLimit | undefined;
    if (rl && typeof rl.limit === 'function' && !(await rl.limit({ key: `login:${username.toLowerCase()}` })).success) {
      c.header('Retry-After', String(onlineRateLimit.retryAfterSec));
      return c.json({ error: 'Đăng nhập tài khoản này quá nhiều lần, thử lại sau một phút' }, 429);
    }
    const row = usernameError(username)
      ? null
      : await c.env.DB
          .prepare('select "userId", "password" from "account" where "providerId" = ? and "accountId" = ?')
          .bind(PASSWORD_PROVIDER, username)
          .first<{ userId: string; password: string | null }>();
    if (!(await verifyPassword(password, row?.password ?? null)) || !row) {
      throw new PasswordError('bad_credentials', 'Sai tên tài khoản hoặc mật khẩu', 401);
    }
    const current = await currentSession(c);
    const s = current && current.playerId === row.userId ? current : await createSessionFor(c.env, row.userId);
    const out: PasswordAuthResponse = {
      token: s.token,
      expiresAt: s.expiresAt,
      playerId: row.userId,
      username,
      switched: current?.playerId !== row.userId,
    };
    return c.json(out);
  }),
);
