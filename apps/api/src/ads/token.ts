// adToken (ads): bằng chứng đã xem xong một quảng cáo thưởng, server cấp sau SSV (native) hoặc /complete (web).
// Dạng "a1.<nonce>.<placement>.<hạn base36>.<HMAC-SHA256 base64url>", HMAC ký cả playerId nên token của người này không dùng
// được cho người khác. Không lưu token: kiểm chữ ký là đủ biết server đã cấp, chống dùng lại nằm trong SQLite của PlayerActor
// theo nonce (objects/ad-proof.ts). Khóa HMAC dẫn từ AUTH_SECRET với nhãn riêng nên không trùng chữ ký phiên.
import { isAdPlacement } from '@nxt/core';
import type { AdPlacement } from '@nxt/core';

const PREFIX = 'a1';
const enc = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let k = keys.get(secret);
  if (!k) {
    k = crypto.subtle.importKey('raw', enc.encode(`nxt-ad-token:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    keys.set(secret, k);
  }
  return k;
}

function b64url(bytes: ArrayBuffer): string {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

const signed = (playerId: string, nonce: string, placement: string, exp: number) => enc.encode(`${PREFIX}|${playerId}|${nonce}|${placement}|${exp}`);

/** Khóa nguồn của token: AUTH_SECRET; bản dev chưa đặt (giống auth/auth.ts) thì dùng khóa dev cố định; nơi khác thiếu thì rỗng (tắt). */
export function adTokenSecret(env: { AUTH_SECRET?: string; ENV_NAME?: string }): string {
  return env.AUTH_SECRET || (env.ENV_NAME === 'dev' ? 'nxt-dev-ad-token-secret' : '');
}

/** Nonce hợp lệ: 16 đến 64 ký tự base64url (server tạo 22). */
export const NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function newNonce(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(16)).buffer as ArrayBuffer);
}

export async function signAdToken(secret: string, playerId: string, nonce: string, placement: AdPlacement, exp: number): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), signed(playerId, nonce, placement, exp));
  return `${PREFIX}.${nonce}.${placement}.${exp.toString(36)}.${b64url(sig)}`;
}

export interface AdTokenClaims {
  nonce: string;
  placement: AdPlacement;
  exp: number;
}

export type AdTokenCheck = { ok: true; claims: AdTokenClaims } | { ok: false; reason: 'format' | 'signature' | 'expired' };

/** Kiểm dạng, chữ ký (so khớp hằng thời gian của WebCrypto) và hạn. Không kiểm dùng lại. */
export async function checkAdToken(secret: string, playerId: string, token: string, now: number): Promise<AdTokenCheck> {
  const parts = token.split('.');
  if (parts.length !== 5 || parts[0] !== PREFIX) return { ok: false, reason: 'format' };
  const [, nonce, placement, expS, sigS] = parts as [string, string, string, string, string];
  const exp = parseInt(expS, 36);
  const sig = unb64url(sigS);
  if (!NONCE_RE.test(nonce) || !isAdPlacement(placement) || !/^[0-9a-z]{1,12}$/.test(expS) || !Number.isSafeInteger(exp) || !sig) {
    return { ok: false, reason: 'format' };
  }
  const good = await crypto.subtle.verify('HMAC', await hmacKey(secret), sig, signed(playerId, nonce, placement, exp));
  if (!good) return { ok: false, reason: 'signature' };
  if (exp <= now) return { ok: false, reason: 'expired' };
  return { ok: true, claims: { nonce, placement, exp } };
}
