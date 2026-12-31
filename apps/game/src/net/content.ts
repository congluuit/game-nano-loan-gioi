// Nội dung game theo KV. Lúc mở game, trước khi vào game (assets/preload.ts preloadBoot, sync.ts startSync chờ):
//   1. nạp bundle đã đệm ở máy (IndexedDB, một bản, tối đa MAX_BUNDLE_CHARS) và dùng ngay qua applyContentBundle của @nxt/core;
//   2. hỏi GET /v1/content?have=<version đang dùng> (chờ tối đa BOOT_WAIT_MS), khác thì nhận bundle, dùng được (cùng lược đồ, phần
//      nguội trùng bản build) thì dùng và đệm lại; máy chủ chưa có nội dung KV thì về bản đóng gói;
//   3. mất mạng, lỗi, quá giờ thì giữ bản đệm hay bản đóng gói. Bản dùng giữ nguyên cả phiên (đổi bản thì tải lại game).
// Lệnh gửi lên kèm activeContentVersion (sync.ts). PlayerActor thấy khác bản của nó thì trả content_stale kèm version của nó:
// followServerContent nạp đúng bản đó vào đệm rồi báo người chơi tải lại (NetStatus.tsx); build này không dùng được bản đó
// (khác lược đồ, file nguội khác) thì báo cập nhật game. Không có backend (offline) thì luôn là bản đóng gói.
import { activeContentVersion, applyContentBundle, builtinContentVersion, checkContentBundle, CONTENT_STALE_TEXT } from '@nxt/core';
import type { ContentBundle } from '@nxt/core';
import { API_URL, apiEnabled } from './api';

/** Bundle lớn hơn chừng này (ký tự JSON) thì vẫn dùng trong phiên nhưng không đệm. */
export const MAX_BUNDLE_CHARS = 4_000_000;
const BOOT_WAIT_MS = 4000;
const FETCH_WAIT_MS = 15000;
const STORE_WAIT_MS = 2000;

/** Câu báo khi bản game này không dùng được nội dung mới của máy chủ. */
export const CONTENT_UPDATE_APP_TEXT = 'Game có bản mới. Tải lại hoặc cập nhật game để chơi tiếp nhé.';

/** Chỗ đệm bundle (IndexedDB trong app, bộ nhớ trong test). */
export interface BundleStore {
  get(): Promise<ContentBundle | null>;
  put(b: ContentBundle): Promise<void>;
  clear(): Promise<void>;
}

export interface ContentDeps {
  fetchFn: typeof fetch;
  store: BundleStore;
  base: string;
  enabled: boolean;
}

function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise(resolve => {
    const t = setTimeout(() => resolve(fallback), ms);
    p.then(v => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(fallback); });
  });
}

// Đệm IndexedDB

const DB_NAME = 'nxt-content';
const STORE = 'bundle';
const KEY = 'current';

function openDb(): Promise<IDBDatabase> {
  return new Promise((ok, fail) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}

function idbRun<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | null): Promise<T | null> {
  return openDb().then(db => new Promise<T | null>((ok, fail) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); ok(req ? (req.result as T) ?? null : null); };
    tx.onerror = () => { db.close(); fail(tx.error); };
    tx.onabort = () => { db.close(); fail(tx.error); };
  }));
}

/** Đệm bằng IndexedDB; trình duyệt chặn hay không có thì đệm không làm gì. */
export function idbBundleStore(): BundleStore {
  const has = typeof indexedDB !== 'undefined';
  return {
    get: async () => {
      if (!has) return null;
      const text = await idbRun<string>('readonly', s => s.get(KEY)).catch(() => null);
      if (typeof text !== 'string') return null;
      try { return JSON.parse(text) as ContentBundle; } catch { return null; }
    },
    put: async b => {
      if (!has) return;
      const text = JSON.stringify(b);
      if (text.length > MAX_BUNDLE_CHARS) return;
      await idbRun('readwrite', s => s.put(text, KEY)).catch(() => null);
    },
    clear: async () => {
      if (!has) return;
      await idbRun('readwrite', s => s.delete(KEY)).catch(() => null);
    }
  };
}

/** Đệm trong bộ nhớ (test). */
export function memoryBundleStore(): BundleStore & { saved: ContentBundle | null } {
  const m = {
    saved: null as ContentBundle | null,
    get: async () => m.saved,
    put: async (b: ContentBundle) => { if (JSON.stringify(b).length <= MAX_BUNDLE_CHARS) m.saved = b; },
    clear: async () => { m.saved = null; }
  };
  return m;
}

function appDeps(): ContentDeps {
  return { fetchFn: (i, r) => fetch(i, r), store: idbBundleStore(), base: API_URL, enabled: apiEnabled() };
}

// Mạng

interface ContentReply { version: string; changed: boolean; bundle?: unknown }

async function ask(deps: ContentDeps, query: string, wait: number): Promise<ContentReply | null> {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), wait);
  try {
    const res = await deps.fetchFn(`${deps.base}/v1/content?${query}`, { signal: ctl?.signal });
    if (!res.ok) return null;
    const r = (await res.json()) as Record<string, unknown>;
    return { version: typeof r['version'] === 'string' ? r['version'] : '', changed: r['changed'] === true, bundle: r['bundle'] };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Mở game

let booting: Promise<string> | null = null;

/**
 * Chọn bản nội dung cho phiên (các bước ở đầu file). Gọi nhiều lần dùng chung một lượt; không bao giờ ném. Trả version đang dùng.
 */
export function bootContent(deps?: ContentDeps): Promise<string> {
  if (deps) return runBoot(deps);
  booting ??= runBoot(appDeps());
  return booting;
}

async function runBoot(deps: ContentDeps): Promise<string> {
  if (!deps.enabled) return activeContentVersion();
  const cached = await withTimeout(deps.store.get(), STORE_WAIT_MS, null);
  if (cached) applyContentBundle(cached);
  const r = await withTimeout(ask(deps, `have=${encodeURIComponent(activeContentVersion())}`, BOOT_WAIT_MS), BOOT_WAIT_MS + 500, null);
  if (!r) return activeContentVersion();
  if (!r.version) {
    // Máy chủ chưa có nội dung KV: dùng bản đóng gói như máy chủ.
    applyContentBundle(null);
    if (cached) await withTimeout(deps.store.clear(), STORE_WAIT_MS, undefined);
    return activeContentVersion();
  }
  if (r.changed && r.bundle) {
    const chk = checkContentBundle(r.bundle);
    if (chk.ok) {
      applyContentBundle(chk.bundle);
      await withTimeout(deps.store.put(chk.bundle), STORE_WAIT_MS, undefined);
    } else {
      // Như server cùng build: bản KV hiện hành không dùng được thì dùng bản đóng gói, không giữ bản đệm cũ hơn.
      applyContentBundle(null);
      if (cached) await withTimeout(deps.store.clear(), STORE_WAIT_MS, undefined);
    }
  }
  return activeContentVersion();
}

// Lệch bản giữa phiên

export type FollowResult = 'reload' | 'update_app';

/**
 * Máy chủ đang dùng bản serverVersion (content_stale): nạp đúng bản đó vào đệm để lần tải lại dùng. 'reload' là tải lại game là
 * khớp (hoặc mạng lỗi, tải lại sẽ hỏi lại), 'update_app' là build này không dùng được bản đó.
 */
export async function followServerContent(serverVersion: string, deps: ContentDeps = appDeps()): Promise<FollowResult> {
  if (!serverVersion || serverVersion === builtinContentVersion()) {
    await withTimeout(deps.store.clear(), STORE_WAIT_MS, undefined);
    return 'reload';
  }
  const cached = await withTimeout(deps.store.get(), STORE_WAIT_MS, null);
  if (cached?.version === serverVersion) return checkContentBundle(cached).ok ? 'reload' : 'update_app';
  const r = await ask(deps, `version=${encodeURIComponent(serverVersion)}`, FETCH_WAIT_MS);
  if (!r?.bundle) return 'reload';
  const chk = checkContentBundle(r.bundle);
  if (!chk.ok || chk.bundle.version !== serverVersion) return 'update_app';
  await withTimeout(deps.store.put(chk.bundle), STORE_WAIT_MS, undefined);
  return 'reload';
}

type StaleListener = (text: string | null) => void;
const staleListeners = new Set<StaleListener>();
let staleText: string | null = null;
let following: Promise<void> | null = null;

/** Câu báo lệch bản đang hiện (null là không có). */
export function contentStaleText(): string | null {
  return staleText;
}

export function onContentStale(fn: StaleListener): () => void {
  staleListeners.add(fn);
  return () => staleListeners.delete(fn);
}

function setStale(text: string | null): void {
  staleText = text;
  for (const fn of staleListeners) fn(text);
}

/** sync.ts gọi khi server trả content_stale: nạp bản của server rồi báo người chơi tải lại (một lần mỗi phiên). */
export function contentStale(serverVersion: string, deps?: ContentDeps): Promise<void> {
  following ??= followServerContent(serverVersion, deps)
    .catch((): FollowResult => 'reload')
    .then(r => setStale(r === 'update_app' ? CONTENT_UPDATE_APP_TEXT : CONTENT_STALE_TEXT));
  return following;
}

/** Người chơi bấm Tải lại ở báo lệch bản. */
export function reloadForContent(): void {
  if (typeof location !== 'undefined') location.reload();
}

/** Cho test: quên lượt mở game và báo lệch bản. */
export function resetContentClient(): void {
  booting = null;
  following = null;
  setStale(null);
  applyContentBundle(null);
}
