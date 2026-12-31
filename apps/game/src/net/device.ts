// Khóa thiết bị cho tài khoản khách, theo đặc tả phía client ở đầu apps/api/src/auth/index.ts.
// Cặp khóa ECDSA P-256 qua WebCrypto. Lưu ở IndexedDB (db "nxt-auth", store "device", khóa "current") với khóa riêng không
// xuất được; không có IndexedDB thì sinh khóa xuất được và lưu JWK ở localStorage "nxt-device" (đường lùi).
// publicKey = base64url(raw 65 byte), deviceId = base64url(SHA-256(raw)), msg = "nxt-guest-v1\n<deviceId>\n<ts>",
// sig = base64url(ECDSA SHA-256 dạng P1363 64 byte). ts tăng ngặt qua các lần ký (lastTs) và cộng độ lệch giờ server.

const DB_NAME = 'nxt-auth';
const STORE = 'device';
const RECORD = 'current';
const LS_KEY = 'nxt-device';
const SIGN_PREFIX = 'nxt-guest-v1';

export interface GuestBody { deviceId: string; publicKey: string; ts: number; sig: string }

interface Device {
  deviceId: string;
  publicKey: string;
  privateKey: CryptoKey;
  lastTs: number;
  /** Ghi lại lastTs vào nơi đã nạp khóa. */
  saveTs: (ts: number) => Promise<void>;
}

/** Thông điệp được ký khi đăng nhập khách. */
export function guestMessage(deviceId: string, ts: number): string {
  return `${SIGN_PREFIX}\n${deviceId}\n${ts}`;
}

export function toB64url(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]!);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  // WebCrypto chỉ có ở ngữ cảnh an toàn (https hoặc localhost); mở bằng IP mạng LAN qua http thì dùng pnpm dev:https.
  if (!s) throw new Error('Trình duyệt không có WebCrypto (cần https hoặc localhost)');
  return s;
}

async function idsOf(pub: CryptoKey): Promise<{ publicKey: string; deviceId: string }> {
  const raw = await subtle().exportKey('raw', pub);
  return { publicKey: toB64url(raw), deviceId: toB64url(await subtle().digest('SHA-256', raw)) };
}

// IndexedDB

interface IdbRecord { keyPair: CryptoKeyPair; deviceId: string; publicKey: string; lastTs: number }

function idbReq<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

function openDb(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
  return idbReq(req);
}

async function idbDevice(): Promise<Device> {
  const db = await openDb();
  const put = (rec: IdbRecord) => idbReq(db.transaction(STORE, 'readwrite').objectStore(STORE).put(rec, RECORD)).then(() => undefined);
  let rec = (await idbReq(db.transaction(STORE, 'readonly').objectStore(STORE).get(RECORD))) as IdbRecord | undefined;
  if (!rec || !rec.keyPair?.privateKey || typeof rec.deviceId !== 'string') {
    const keyPair = await subtle().generateKey(ALG, false, ['sign', 'verify']);
    rec = { keyPair, ...(await idsOf(keyPair.publicKey)), lastTs: 0 };
    await put(rec);
  }
  const r = rec;
  return { deviceId: r.deviceId, publicKey: r.publicKey, privateKey: r.keyPair.privateKey, lastTs: r.lastTs || 0, saveTs: ts => put({ ...r, lastTs: ts }) };
}

// LocalStorage (đường lùi)

interface LsRecord { priv: JsonWebKey; deviceId: string; publicKey: string; lastTs: number }

async function lsDevice(storage: Storage | null): Promise<Device> {
  let rec: LsRecord | null = null;
  try {
    const raw = storage?.getItem(LS_KEY);
    if (raw) {
      const d = JSON.parse(raw) as LsRecord;
      if (d && d.priv && typeof d.deviceId === 'string' && typeof d.publicKey === 'string') rec = d;
    }
  } catch { /* hỏng: sinh khóa mới (thành tài khoản khách mới) */ }
  let privateKey: CryptoKey;
  if (rec) privateKey = await subtle().importKey('jwk', rec.priv, ALG, false, ['sign']);
  else {
    const pair = await subtle().generateKey(ALG, true, ['sign', 'verify']);
    privateKey = pair.privateKey;
    rec = { priv: await subtle().exportKey('jwk', pair.privateKey), ...(await idsOf(pair.publicKey)), lastTs: 0 };
  }
  const r = rec;
  const write = (lastTs: number) => { try { storage?.setItem(LS_KEY, JSON.stringify({ ...r, lastTs })); } catch { /* bị chặn: khóa chỉ sống trong phiên */ } };
  write(r.lastTs || 0);
  return { deviceId: r.deviceId, publicKey: r.publicKey, privateKey, lastTs: r.lastTs || 0, saveTs: async ts => write(ts) };
}

// Ký

let cached: Promise<Device> | null = null;
let clockOffset = 0;

function load(storage: Storage | null): Promise<Device> {
  cached ??= (async () => {
    if (typeof indexedDB !== 'undefined') {
      try { return await idbDevice(); } catch { /* IndexedDB bị chặn (duyệt riêng tư): dùng localStorage */ }
    }
    return lsDevice(storage);
  })().catch(e => { cached = null; throw e; });
  return cached;
}

/** Server báo lệch giờ (clock_skew, replay): ký lại theo giờ server. */
export function setGuestClock(serverNow: number, now = Date.now()): void {
  clockOffset = serverNow - now;
}

/** Thân POST /v1/auth/guest. */
export async function guestBody(storage: Storage | null, now = Date.now()): Promise<GuestBody> {
  const d = await load(storage);
  const ts = Math.max(Math.floor(now + clockOffset), d.lastTs + 1);
  d.lastTs = ts;
  await d.saveTs(ts);
  const sig = await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, d.privateKey, new TextEncoder().encode(guestMessage(d.deviceId, ts)));
  return { deviceId: d.deviceId, publicKey: d.publicKey, ts, sig: toB64url(sig) };
}

/** Test: quên khóa đã nạp trong bộ nhớ và độ lệch giờ. */
export function resetDeviceCache(): void {
  cached = null;
  clockOffset = 0;
}
