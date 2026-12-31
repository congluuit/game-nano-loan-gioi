// Đọc Bearer, kiểm phiên better-auth, bộ nhớ đệm kiểm token trong isolate; tạo và hủy phiên cho luồng OAuth.
import type { Context } from 'hono';
import type { AppEnv, Env } from '../env';
import { getAuth } from './auth';

/** Giữ kết quả kiểm token trong isolate một lúc để /cmd không đọc D1 mỗi lần. Thu hồi phiên chậm tối đa chừng này. */
const CACHE_MS = 60_000;
const CACHE_MAX = 2000;
const sessionCache = new Map<string, { playerId: string; expiresAt: number; checkedAt: number }>();

export function cacheGet(token: string, now: number): string | null {
  const hit = sessionCache.get(token);
  if (!hit) return null;
  if (now - hit.checkedAt > CACHE_MS || hit.expiresAt <= now) {
    sessionCache.delete(token);
    return null;
  }
  return hit.playerId;
}

export function cacheSet(token: string, playerId: string, expiresAt: number, now: number): void {
  if (sessionCache.size >= CACHE_MAX) {
    const oldest = sessionCache.keys().next().value;
    if (oldest !== undefined) sessionCache.delete(oldest);
  }
  sessionCache.set(token, { playerId, expiresAt, checkedAt: now });
}

/** Bỏ token khỏi bộ nhớ đệm của isolate này (refresh, logout). Isolate khác vẫn nhận tối đa CACHE_MS. */
export function forgetSession(token: string): void {
  sessionCache.delete(token);
}

/** Xóa bộ nhớ đệm phiên (test dùng). */
export function clearSessionCache(): void {
  sessionCache.clear();
}

export function bearerToken(c: Context<AppEnv>): string | null {
  const h = c.req.header('Authorization') ?? '';
  if (h.slice(0, 7).toLowerCase() !== 'bearer ') return null;
  const token = h.slice(7).trim();
  return /^[A-Za-z0-9._%-]{16,256}$/.test(token) ? token : null;
}

export interface ValidSession {
  token: string;
  playerId: string;
  expiresAt: number;
}

export async function lookupSession(env: Env, token: string): Promise<ValidSession | null> {
  const auth = getAuth(env);
  const res = await auth.api.getSession({ headers: new Headers({ authorization: `Bearer ${token}` }) });
  if (!res) return null;
  return { token: res.session.token, playerId: res.user.id, expiresAt: res.session.expiresAt.getTime() };
}

/** Phiên của Bearer trong yêu cầu, không có hoặc hết hạn thì null (không đọc bộ nhớ đệm: luồng OAuth cần chắc chắn). */
export async function currentSession(c: Context<AppEnv>): Promise<ValidSession | null> {
  const token = bearerToken(c);
  return token ? lookupSession(c.env, token) : null;
}

export async function createSessionFor(env: Env, userId: string): Promise<ValidSession> {
  const ctx = await getAuth(env).$context;
  const s = await ctx.internalAdapter.createSession(userId);
  return { token: s.token, playerId: userId, expiresAt: s.expiresAt.getTime() };
}

export async function destroySession(env: Env, token: string): Promise<void> {
  const ctx = await getAuth(env).$context;
  await ctx.internalAdapter.deleteSession(token);
  sessionCache.delete(token);
}
