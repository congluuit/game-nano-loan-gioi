// State OAuth và ticket một lần, lưu ở bảng verification của better-auth (identifier, value JSON, expiresAt).
// Không dùng cookie: game và API khác origin, Apple gọi callback bằng POST chéo trang nên cookie SameSite không theo.
// Lấy ra bằng DELETE ... RETURNING nên mỗi state, ticket chỉ dùng được đúng một lần kể cả khi hai yêu cầu đến cùng lúc.
import type { AuthProvider } from '@nxt/core';
import { base64urlEncode } from '../device';

export const STATE_TTL_MS = 10 * 60_000;
export const TICKET_TTL_MS = 2 * 60_000;

const STATE_PREFIX = 'nxt-oauth-state:';
const TICKET_PREFIX = 'nxt-oauth-ticket:';

/** Chuỗi ngẫu nhiên base64url từ n byte. */
export function randomToken(bytes = 32): string {
  return base64urlEncode(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function pkceChallenge(verifier: string): Promise<string> {
  return base64urlEncode(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
}

export interface OAuthStateRecord {
  provider: AuthProvider;
  mode: 'link' | 'login';
  returnTo: string;
  verifier: string;
  nonce: string;
  /** Người chơi gửi Bearer lúc start (bắt buộc với link), null là chưa có phiên. */
  userId: string | null;
}

export interface TicketRecord {
  userId: string;
  switched: boolean;
  /** Tài khoản provider đã gắn với người chơi khác (chỉ khi link): finish trả conflict, finish { switch: true } đổi sang. */
  conflictUserId?: string;
  /**
   * Người chơi gửi Bearer lúc start (OAuthStateRecord.userId). Có thì finish phải mang đúng phiên người này, để ticket lọt ra
   * ngoài (app khác khai cùng scheme nxt, lịch sử trình duyệt) không đổi được thành phiên.
   * null hay thiếu (ticket cũ trước bản này) là không ràng buộc.
   */
  startedBy?: string | null;
}

const TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;

async function put(db: D1Database, identifier: string, value: unknown, ttlMs: number): Promise<void> {
  const now = Date.now();
  await db
    .prepare('insert into "verification" ("id", "identifier", "value", "expiresAt", "createdAt", "updatedAt") values (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), identifier, JSON.stringify(value), new Date(now + ttlMs).toISOString(), new Date(now).toISOString(), new Date(now).toISOString())
    .run();
}

function expired(expiresAt: unknown, now: number): boolean {
  const t = typeof expiresAt === 'number' ? expiresAt : Date.parse(String(expiresAt));
  return !Number.isFinite(t) || t <= now;
}

function parse<T>(row: { value: string; expiresAt: unknown } | null): T | null {
  if (!row || expired(row.expiresAt, Date.now())) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

async function take<T>(db: D1Database, identifier: string): Promise<T | null> {
  const row = await db
    .prepare('delete from "verification" where "identifier" = ? returning "value", "expiresAt"')
    .bind(identifier)
    .first<{ value: string; expiresAt: unknown }>();
  return parse<T>(row);
}

async function peek<T>(db: D1Database, identifier: string): Promise<T | null> {
  const row = await db
    .prepare('select "value", "expiresAt" from "verification" where "identifier" = ?')
    .bind(identifier)
    .first<{ value: string; expiresAt: unknown }>();
  return parse<T>(row);
}

export async function saveState(db: D1Database, state: string, rec: OAuthStateRecord): Promise<void> {
  await put(db, STATE_PREFIX + state, rec, STATE_TTL_MS);
}

export async function takeState(db: D1Database, state: string): Promise<OAuthStateRecord | null> {
  if (!TOKEN_RE.test(state)) return null;
  return take<OAuthStateRecord>(db, STATE_PREFIX + state);
}

export async function saveTicket(db: D1Database, rec: TicketRecord): Promise<string> {
  const ticket = randomToken(32);
  await put(db, TICKET_PREFIX + ticket, rec, TICKET_TTL_MS);
  return ticket;
}

export async function peekTicket(db: D1Database, ticket: string): Promise<TicketRecord | null> {
  if (!TOKEN_RE.test(ticket)) return null;
  return peek<TicketRecord>(db, TICKET_PREFIX + ticket);
}

export async function takeTicket(db: D1Database, ticket: string): Promise<TicketRecord | null> {
  if (!TOKEN_RE.test(ticket)) return null;
  return take<TicketRecord>(db, TICKET_PREFIX + ticket);
}

/** Dọn state, ticket quá hạn (cron gọi được; mỗi lần start cũng dọn bớt). */
export async function purgeExpired(db: D1Database, now = Date.now()): Promise<void> {
  await db
    .prepare('delete from "verification" where ("identifier" like ? or "identifier" like ?) and "expiresAt" < ?')
    .bind(`${STATE_PREFIX}%`, `${TICKET_PREFIX}%`, new Date(now).toISOString())
    .run();
}
