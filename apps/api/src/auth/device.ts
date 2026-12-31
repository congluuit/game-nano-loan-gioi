// Kiểm chữ ký thiết bị khách: ECDSA P-256 + SHA-256 qua WebCrypto (chạy được trong Worker, Node 22 và trình duyệt).
// Đặc tả phía client ở đầu auth/index.ts.

/** Tiền tố thông điệp ký, đổi khi đổi định dạng để chữ ký cũ không dùng lại được. */
export const SIGN_PREFIX = 'nxt-guest-v1';
/** Lệch giờ tối đa giữa ts của client và giờ server. */
export const MAX_SKEW_MS = 5 * 60 * 1000;

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN_ALG = { name: 'ECDSA', hash: 'SHA-256' } as const;

/** deviceId: base64url(SHA-256(khóa công khai raw 65 byte)), 43 ký tự. */
export const DEVICE_ID_RE = /^[A-Za-z0-9_-]{43}$/;
/** Khóa công khai raw không nén (0x04 || X || Y), 65 byte, base64url 87 ký tự. */
export const PUBLIC_KEY_RE = /^[A-Za-z0-9_-]{87}$/;
/** Chữ ký IEEE P1363 (r || s), 64 byte, base64url 86 ký tự. Đây là dạng WebCrypto trả ra. */
export const SIG_RE = /^[A-Za-z0-9_-]{86}$/;

export function base64urlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Thông điệp client ký: "nxt-guest-v1\n<deviceId>\n<ts>". */
export function signMessage(deviceId: string, ts: number): string {
  return `${SIGN_PREFIX}\n${deviceId}\n${ts}`;
}

export async function deviceIdOf(publicKey: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', base64urlDecode(publicKey));
  return base64urlEncode(digest);
}

export interface GuestBody {
  deviceId: string;
  publicKey: string;
  ts: number;
  sig: string;
}

/** Kiểm hình dạng thân POST /guest, sai thì trả null. */
export function parseGuestBody(body: unknown): GuestBody | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.deviceId !== 'string' || !DEVICE_ID_RE.test(b.deviceId)) return null;
  if (typeof b.publicKey !== 'string' || !PUBLIC_KEY_RE.test(b.publicKey)) return null;
  if (typeof b.sig !== 'string' || !SIG_RE.test(b.sig)) return null;
  if (typeof b.ts !== 'number' || !Number.isSafeInteger(b.ts) || b.ts <= 0) return null;
  return { deviceId: b.deviceId, publicKey: b.publicKey, ts: b.ts, sig: b.sig };
}

/** deviceId khớp khóa và chữ ký đúng trên signMessage(deviceId, ts). */
export async function verifyGuest(b: GuestBody): Promise<boolean> {
  if ((await deviceIdOf(b.publicKey)) !== b.deviceId) return false;
  const raw = base64urlDecode(b.publicKey);
  if (raw.length !== 65 || raw[0] !== 0x04) return false;
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey('raw', raw, ALG, false, ['verify']);
  } catch {
    return false;
  }
  const data = new TextEncoder().encode(signMessage(b.deviceId, b.ts));
  try {
    return await crypto.subtle.verify(SIGN_ALG, key, base64urlDecode(b.sig), data);
  } catch {
    return false;
  }
}

/** Phía client (và test): sinh cặp khóa, deviceId, chữ ký. Server không dùng. */
export async function createDeviceKey(extractable = false): Promise<{ keyPair: CryptoKeyPair; publicKey: string; deviceId: string }> {
  const keyPair = (await crypto.subtle.generateKey(ALG, extractable, ['sign', 'verify'])) as CryptoKeyPair;
  const publicKey = base64urlEncode((await crypto.subtle.exportKey('raw', keyPair.publicKey)) as ArrayBuffer);
  return { keyPair, publicKey, deviceId: await deviceIdOf(publicKey) };
}

export async function signGuest(privateKey: CryptoKey, deviceId: string, ts: number): Promise<string> {
  const sig = await crypto.subtle.sign(SIGN_ALG, privateKey, new TextEncoder().encode(signMessage(deviceId, ts)));
  return base64urlEncode(sig);
}
