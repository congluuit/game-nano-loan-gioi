// Web push chuẩn (push): mã hóa nội dung aes128gcm theo RFC 8291 và RFC 8188 (một bản ghi), xác thực VAPID theo
// RFC 8292 (JWT ES256 ký bằng jose). Chỉ dùng WebCrypto nên chạy được trên Workers và Node 20 trở lên (test).
// Đã so ý tưởng với block65/webcrypto-web-push (MIT) và web-push của Node: cùng luồng ECDH, HKDF, AES-GCM; ở đây tự viết gọn
// vì chỉ cần một bản ghi (nội dung dưới 4 KB) và đã có jose.
// Định dạng thân (RFC 8188 mục 2.1): salt (16) | rs (uint32 big endian, 4096) | idlen (1, = 65) | keyid (khóa công khai tạm
// của server, 65 byte không nén) | bản mã AES-128-GCM của (nội dung | 0x02).
import { importJWK, SignJWT } from 'jose';
import { b64urlDecode, b64urlEncode, concatBytes, utf8 } from './b64';

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Khóa VAPID dạng base64url: công khai 65 byte không nén (0x04 | x | y), riêng 32 byte (d). */
export interface VapidKeys { publicKey: string; privateKey: string; subject: string }

export interface WebPushSubscription { endpoint: string; keys: { p256dh: string; auth: string } }

export type SendOutcome = 'ok' | 'dead' | 'error';

const RECORD_SIZE = 4096;
const subtle = () => crypto.subtle;

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, data));
}

/** HKDF-SHA-256 một khối (độ dài tối đa 32 byte, đủ cho mọi khóa ở đây). */
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> {
  const prk = await hmac(salt, ikm);
  return (await hmac(prk, concatBytes(info, new Uint8Array([1])))).slice(0, len);
}

/** ECDH P-256: khóa riêng của mình với khóa công khai thô 65 byte của bên kia. */
export async function ecdh(priv: CryptoKey, pub: Uint8Array): Promise<Uint8Array> {
  const pk = await subtle().importKey('raw', pub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  // workers-types ghi khóa là $public; runtime (workerd, Node) nhận tên chuẩn public.
  const alg = { name: 'ECDH', public: pk } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  return new Uint8Array(await subtle().deriveBits(alg, priv, 256));
}

/** Khóa nội dung và nonce (RFC 8291 mục 3.3, 3.4), dùng chung cho mã hóa và giải mã (test). */
export async function deriveContentKeys(ecdhSecret: Uint8Array, authSecret: Uint8Array, uaPublic: Uint8Array, asPublic: Uint8Array, salt: Uint8Array): Promise<{ cek: Uint8Array; nonce: Uint8Array }> {
  const keyInfo = concatBytes(utf8('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  return { cek, nonce };
}

export interface EncryptOpts {
  /** Chỉ test: cố định salt và cặp khóa tạm. */
  salt?: Uint8Array;
  asKeys?: CryptoKeyPair;
}

/** Mã hóa nội dung cho một PushSubscription (p256dh, auth base64url). */
export async function encryptPayload(p256dh: string, auth: string, plaintext: Uint8Array, opts: EncryptOpts = {}): Promise<Uint8Array> {
  const uaPublic = b64urlDecode(p256dh);
  const authSecret = b64urlDecode(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('p256dh không phải khóa P-256 không nén');
  if (authSecret.length < 16) throw new Error('auth quá ngắn');
  if (plaintext.length > RECORD_SIZE - 17 - 86) throw new Error('nội dung quá dài cho một bản ghi');
  const as = opts.asKeys ?? (await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair);
  const asPublic = new Uint8Array(await subtle().exportKey('raw', as.publicKey) as ArrayBuffer);
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const secret = await ecdh(as.privateKey, uaPublic);
  const { cek, nonce } = await deriveContentKeys(secret, authSecret, uaPublic, asPublic, salt);
  const key = await subtle().importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const padded = concatBytes(plaintext, new Uint8Array([2]));
  const cipher = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce }, key, padded));
  const header = new Uint8Array(16 + 4 + 1);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = asPublic.length;
  return concatBytes(header, asPublic, cipher);
}

const keyCache = new Map<string, CryptoKey>();

async function vapidSigningKey(v: VapidKeys): Promise<CryptoKey> {
  const hit = keyCache.get(v.privateKey);
  if (hit) return hit;
  const pub = b64urlDecode(v.publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC_KEY không phải khóa P-256 không nén');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64urlEncode(pub.slice(1, 33)), y: b64urlEncode(pub.slice(33, 65)), d: v.privateKey };
  const key = await importJWK(jwk, 'ES256') as CryptoKey;
  keyCache.set(v.privateKey, key);
  return key;
}

/** Header Authorization VAPID (RFC 8292 mục 3): aud là origin của endpoint, hạn 12 giờ. */
export async function vapidAuthorization(endpoint: string, v: VapidKeys, now: number): Promise<string> {
  const aud = new URL(endpoint).origin;
  const jwt = await new SignJWT({ aud, sub: v.subject })
    .setProtectedHeader({ typ: 'JWT', alg: 'ES256' })
    .setExpirationTime(Math.floor(now / 1000) + 12 * 3600)
    .sign(await vapidSigningKey(v));
  return `vapid t=${jwt}, k=${v.publicKey}`;
}

export function parseSubscription(raw: string): WebPushSubscription | null {
  try {
    const s = JSON.parse(raw) as Partial<WebPushSubscription>;
    if (typeof s.endpoint !== 'string' || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return null;
    return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
  } catch {
    return null;
  }
}

/** Gửi một tin. 404, 410 là đăng ký đã chết (trình duyệt gỡ, hết hạn): bên gọi xóa khỏi D1. */
export async function sendWebPush(sub: WebPushSubscription, payload: string, v: VapidKeys, ttlSeconds: number, opts: { fetch?: FetchFn; now?: number; topic?: string } = {}): Promise<SendOutcome> {
  const f = opts.fetch ?? ((i, r) => fetch(i, r));
  const body = await encryptPayload(sub.keys.p256dh, sub.keys.auth, utf8(payload));
  const headers: Record<string, string> = {
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    TTL: String(Math.max(0, Math.floor(ttlSeconds))),
    Urgency: 'normal',
    Authorization: await vapidAuthorization(sub.endpoint, v, opts.now ?? Date.now())
  };
  // Topic (RFC 8030 mục 5.4) thay tin cũ cùng chủ đề còn chờ trên dịch vụ push; tối đa 32 ký tự base64url.
  if (opts.topic) headers.Topic = opts.topic.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const res = await f(sub.endpoint, { method: 'POST', headers, body });
  if (res.status === 404 || res.status === 410) return 'dead';
  if (res.ok) return 'ok';
  console.error(`webpush ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return 'error';
}

/** Sinh cặp khóa VAPID mới (base64url). Dùng ở vapid.ts cho bản dev và script gen-vapid. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const kp = await subtle().generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pub = new Uint8Array(await subtle().exportKey('raw', kp.publicKey) as ArrayBuffer);
  const jwk = await subtle().exportKey('jwk', kp.privateKey) as JsonWebKey;
  return { publicKey: b64urlEncode(pub), privateKey: jwk.d! };
}
