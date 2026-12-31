// Vé mở WebSocket chat bang. Trình duyệt không gửi được Authorization khi mở WebSocket nên
// POST /v1/guild/chat/ticket (có phiên) cấp vé ngắn hạn, GET /v1/guildchat?ticket= kiểm vé rồi mới nâng cấp.
// Dạng vé: base64url(JSON payload) + "." + base64url(HMAC-SHA256(khóa, "nxt-guildchat-v1." + phần đầu)).
// Khóa là AUTH_SECRET (dev chưa đặt thì dùng khóa dev cố định, như auth/auth.ts).
import type { Env } from '../env';

export interface ChatTicketPayload {
  /** playerId */
  p: string;
  /** guildId */
  g: string;
  /** Tên hiển thị lúc cấp vé. */
  n: string;
  /** Id ảnh đại diện. */
  a: string;
  /** Hết hạn (ms). */
  e: number;
}

export type TicketError = 'malformed' | 'bad_signature' | 'expired';

const PREFIX = 'nxt-guildchat-v1.';
/** Vé Liên Hoan Bang: tiền tố riêng để vé chat không mở được phòng tiệc và ngược lại. */
export const PARTY_TICKET_PREFIX = 'nxt-guildparty-v1.';
const DEV_CHAT_SECRET = 'nxt-dev-guildchat-chi-dung-cho-wrangler-dev-local-0001';

/** Khóa ký vé: AUTH_SECRET, riêng dev cho phép thiếu. */
export function chatSecret(env: Pick<Env, 'AUTH_SECRET' | 'ENV_NAME'>): string {
  const s = env.AUTH_SECRET || (env.ENV_NAME === 'dev' ? DEV_CHAT_SECRET : '');
  if (!s) throw new Error('Thiếu AUTH_SECRET (wrangler secret put AUTH_SECRET)');
  return s;
}

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, ch => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    if (keyCache.size > 8) keyCache.clear();
    keyCache.set(secret, k);
  }
  return k;
}

/** Ký vé. */
export async function signTicket(secret: string, payload: ChatTicketPayload, prefix = PREFIX): Promise<string> {
  const head = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(prefix + head));
  return `${head}.${b64url(new Uint8Array(sig))}`;
}

/** Kiểm vé: chữ ký đúng (so hằng thời gian qua subtle.verify), chưa hết hạn, trường đủ kiểu. */
export async function verifyTicket(
  secret: string,
  ticket: string,
  now: number,
  prefix = PREFIX
): Promise<{ ok: true; payload: ChatTicketPayload } | { ok: false; error: TicketError }> {
  if (typeof ticket !== 'string' || ticket.length > 2048) return { ok: false, error: 'malformed' };
  const dot = ticket.indexOf('.');
  if (dot <= 0 || dot !== ticket.lastIndexOf('.')) return { ok: false, error: 'malformed' };
  const head = ticket.slice(0, dot);
  const sig = unb64url(ticket.slice(dot + 1));
  const body = unb64url(head);
  if (!sig || !body || sig.length !== 32) return { ok: false, error: 'malformed' };
  const good = await crypto.subtle.verify('HMAC', await hmacKey(secret), sig, enc.encode(prefix + head));
  if (!good) return { ok: false, error: 'bad_signature' };
  let p: Partial<ChatTicketPayload>;
  try {
    p = JSON.parse(new TextDecoder().decode(body)) as Partial<ChatTicketPayload>;
  } catch {
    return { ok: false, error: 'malformed' };
  }
  if (typeof p.p !== 'string' || !p.p || typeof p.g !== 'string' || !p.g || typeof p.n !== 'string' ||
      typeof p.a !== 'string' || typeof p.e !== 'number') {
    return { ok: false, error: 'malformed' };
  }
  if (p.e <= now) return { ok: false, error: 'expired' };
  return { ok: true, payload: p as ChatTicketPayload };
}
