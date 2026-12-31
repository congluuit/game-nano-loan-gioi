// Khóa công khai kiểm SSV của AdMob (ads). Lấy ở verifier-keys.json của Google, giữ trong bộ nhớ isolate 24 giờ và nhờ
// cache của Cloudflare (cf.cacheTtl). Gặp key_id lạ thì nạp lại ngay (Google xoay khóa), tối đa một lần mỗi phút.
// Test gọi seedVerifierKeys để dùng khóa tự sinh thay vì gọi mạng.
import { importVerifierKey } from './ssv';
import type { VerifierKey } from './ssv';

export const VERIFIER_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
const TTL_MS = 24 * 3_600_000;
const REFETCH_MIN_MS = 60_000;

interface KeyCache {
  keys: Map<number, VerifierKey>;
  fetchedAt: number;
  /** Khóa nạp tay (test): không bao giờ gọi mạng. */
  pinned: boolean;
}

let cache: KeyCache | null = null;
let inflight: Promise<KeyCache> | null = null;

/** Nạp từ JSON dạng { keys: [{ keyId, base64 }] }. Khóa hỏng bị bỏ qua. */
export async function loadVerifierKeys(json: unknown): Promise<Map<number, VerifierKey>> {
  const out = new Map<number, VerifierKey>();
  const list = json && typeof json === 'object' && Array.isArray((json as { keys?: unknown }).keys) ? (json as { keys: unknown[] }).keys : [];
  for (const k of list) {
    if (!k || typeof k !== 'object') continue;
    const { keyId, base64 } = k as { keyId?: unknown; base64?: unknown };
    const id = Number(keyId);
    if (!Number.isSafeInteger(id) || typeof base64 !== 'string') continue;
    const key = await importVerifierKey(base64);
    if (key) out.set(id, key);
  }
  return out;
}

/** Chỉ cho test: dùng bộ khóa này, không gọi mạng. null để bỏ. */
export async function seedVerifierKeys(json: unknown | null): Promise<number> {
  if (json === null) {
    cache = null;
    return 0;
  }
  cache = { keys: await loadVerifierKeys(json), fetchedAt: Date.now(), pinned: true };
  return cache.keys.size;
}

async function fetchKeys(now: number): Promise<KeyCache> {
  inflight ??= (async () => {
    try {
      const res = await fetch(VERIFIER_KEYS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } } as RequestInit);
      if (!res.ok) throw new Error(`verifier-keys HTTP ${res.status}`);
      const keys = await loadVerifierKeys(await res.json());
      if (keys.size === 0) throw new Error('verifier-keys rỗng');
      cache = { keys, fetchedAt: now, pinned: false };
      return cache;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Khóa theo key_id. Không có thì null (sau khi đã thử nạp lại). Lỗi mạng mà còn khóa cũ thì dùng khóa cũ. */
export async function verifierKey(keyId: number, now = Date.now()): Promise<VerifierKey | null> {
  const c = cache;
  if (c?.pinned) return c.keys.get(keyId) ?? null;
  const stale = !c || now - c.fetchedAt > TTL_MS;
  const missing = !!c && !c.keys.has(keyId) && now - c.fetchedAt > REFETCH_MIN_MS;
  if (stale || missing) {
    try {
      return (await fetchKeys(now)).keys.get(keyId) ?? null;
    } catch (e) {
      console.error(`ads: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return cache?.keys.get(keyId) ?? null;
}
