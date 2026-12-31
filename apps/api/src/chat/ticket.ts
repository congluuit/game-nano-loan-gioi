// Vé mở WebSocket chat thế giới và chat riêng. Cùng cách chat bang (objects/guild-chat-ticket.ts):
// base64url(JSON payload) + "." + base64url(HMAC-SHA256(AUTH_SECRET, "nxt-worldchat-v1." + phần đầu)). Tiền tố khác chat bang nên
// vé bang không mở được chat thế giới và ngược lại. Khóa lấy bằng chatSecret của chat bang.
import { chatSecret } from '../objects/guild-chat-ticket';

export { chatSecret };

/** Người đang nối (gắn vào socket bằng serializeAttachment). */
export interface ChatWho {
  /** playerId */
  p: string;
  /** Tên, ảnh đại diện, khung, mã người chơi lúc cấp vé. */
  n: string;
  a: string;
  f: string;
  c: string;
  /** Bị cấm chat tới (ms), 0 là không. */
  m: number;
}

export interface WorldTicketPayload extends ChatWho {
  k: 'w';
  /** Phòng. */
  r: number;
  /** Cụm của phòng (thiếu là '' Alpha, vé cấp trước đây). */
  w?: string;
  /** Kênh mặc định của socket (world, recruit). */
  h: 'world' | 'recruit';
  /** Hết hạn (ms). */
  e: number;
}

export interface DmTicketPayload extends ChatWho {
  k: 'd';
  /** Người bên kia. */
  o: string;
  e: number;
}

export type ChatTicketPayload = WorldTicketPayload | DmTicketPayload;
export type ChatTicketError = 'malformed' | 'bad_signature' | 'expired';

const PREFIX = 'nxt-worldchat-v1.';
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

export async function signChatTicket(secret: string, payload: ChatTicketPayload): Promise<string> {
  const head = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(PREFIX + head));
  return `${head}.${b64url(new Uint8Array(sig))}`;
}

const isStr = (x: unknown): x is string => typeof x === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export async function verifyChatTicket(
  secret: string, ticket: string, now: number
): Promise<{ ok: true; payload: ChatTicketPayload } | { ok: false; error: ChatTicketError }> {
  if (typeof ticket !== 'string' || ticket.length > 4096) return { ok: false, error: 'malformed' };
  const dot = ticket.indexOf('.');
  if (dot <= 0 || dot !== ticket.lastIndexOf('.')) return { ok: false, error: 'malformed' };
  const head = ticket.slice(0, dot);
  const sig = unb64url(ticket.slice(dot + 1));
  const body = unb64url(head);
  if (!sig || !body || sig.length !== 32) return { ok: false, error: 'malformed' };
  if (!(await crypto.subtle.verify('HMAC', await hmacKey(secret), sig, enc.encode(PREFIX + head)))) return { ok: false, error: 'bad_signature' };
  let p: Record<string, unknown>;
  try {
    p = JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'malformed' };
  }
  const who = isStr(p['p']) && p['p'] && isStr(p['n']) && isStr(p['a']) && isStr(p['f']) && isStr(p['c']) && isNum(p['m']) && isNum(p['e']);
  const world = p['k'] === 'w' && isNum(p['r']) && (p['h'] === 'world' || p['h'] === 'recruit') && (p['w'] === undefined || (isStr(p['w']) && p['w'].length <= 16));
  const dm = p['k'] === 'd' && isStr(p['o']) && p['o'];
  if (!who || !(world || dm)) return { ok: false, error: 'malformed' };
  if ((p['e'] as number) <= now) return { ok: false, error: 'expired' };
  return { ok: true, payload: p as unknown as ChatTicketPayload };
}

/** Người nối gửi vào DO qua header X-Chat-Who (JSON mã hóa URI vì header chỉ nhận ASCII). */
export const encodeWho = (w: ChatWho): string => encodeURIComponent(JSON.stringify({ p: w.p, n: w.n, a: w.a, f: w.f, c: w.c, m: w.m }));

export function decodeWho(raw: string | null): ChatWho | null {
  if (!raw) return null;
  try {
    const x = JSON.parse(decodeURIComponent(raw)) as Partial<ChatWho>;
    if (!isStr(x.p) || !x.p) return null;
    return {
      p: x.p, n: isStr(x.n) ? x.n.slice(0, 40) : '', a: isStr(x.a) ? x.a.slice(0, 64) : '', f: isStr(x.f) ? x.f.slice(0, 64) : '',
      c: isStr(x.c) ? x.c.slice(0, 16) : '', m: isNum(x.m) ? x.m : 0
    };
  } catch {
    return null;
  }
}
