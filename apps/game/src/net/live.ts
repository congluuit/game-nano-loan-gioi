// Cờ tính năng và lịch sự kiện từ server. Đọc GET /v1/live lúc mở app và định kỳ
// (gọi loadLive), áp lịch sự kiện bằng applyLiveEvents của @nxt/core qua liveContent. Bản cuối cùng nhận được nhớ ở
// localStorage để mở app khi mất mạng vẫn dùng. Không có backend thì null (dùng events.json đóng gói, cờ undefined).
// startLiveRefresh hỏi lại mỗi 10 phút và khi app quay về foreground; refreshLive hỏi có chặn dồn dập.
import { applyLiveEvents, checkLiveEvents, checkLiveFlags } from '@nxt/core';
import type { GameContent, LiveConfig, LiveFlag } from '@nxt/core';
import { API_URL, apiEnabled } from './api';

const STORE_KEY = 'nxt-live';
const TIMEOUT_MS = 8000;

/** Kiểm thân /v1/live (hoặc bản lưu): phần hỏng bỏ đi thay vì làm hỏng cả cấu hình. */
function parseLive(raw: unknown): LiveConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const flags = checkLiveFlags(r['flags']);
  const events = r['events'] === null ? null : checkLiveEvents(r['events']);
  return {
    flags: flags.ok ? flags.value : {},
    events: events && events.ok ? events.value : null,
    content: typeof r['content'] === 'string' ? r['content'] : '',
    at: typeof r['at'] === 'number' ? r['at'] : 0
  };
}

function readStored(): LiveConfig | null {
  if (!apiEnabled()) return null;
  try {
    const s = localStorage.getItem(STORE_KEY);
    return s ? parseLive(JSON.parse(s)) : null;
  } catch {
    return null;
  }
}

let current: LiveConfig | null = readStored();
const listeners = new Set<(live: LiveConfig | null) => void>();

/** Hỏi server; lỗi mạng thì giữ bản đang có. Trả bản hiện hành (null khi offline và chưa từng nhận). */
export async function loadLive(fetchFn: typeof fetch = fetch): Promise<LiveConfig | null> {
  if (!apiEnabled()) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(`${API_URL}/v1/live`, { signal: ctl.signal });
    if (!res.ok) return current;
    const live = parseLive(await res.json());
    if (!live) return current;
    current = live;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(live)); } catch { /* đầy bộ nhớ thì thôi */ }
    for (const fn of listeners) fn(live);
    return live;
  } catch {
    return current;
  } finally {
    clearTimeout(timer);
  }
}

// Hỏi lại định kỳ
// Lịch sự kiện admin đặt tay có thể đổi khi app đang mở: hỏi lại mỗi 10 phút và khi app quay về foreground (visibilitychange), áp như
// lúc khởi động (onLive báo store setLiveEvents, màn Sự kiện vẽ lại). Quay về foreground liền nhau thì bỏ qua nếu vừa hỏi chưa tới
// REFRESH_MIN_MS. Tab ẩn thì nhịp 10 phút bỏ lượt (đỡ tốn pin), hiện lại sẽ hỏi bù.
export const REFRESH_EVERY_MS = 10 * 60 * 1000;
const REFRESH_MIN_MS = 30 * 1000;
let lastAsk = 0;
let inflight: Promise<LiveConfig | null> | null = null;
let stopRefresh: (() => void) | null = null;

/** Hỏi lại /v1/live nếu lần hỏi trước đã cũ hơn minAgeMs (mặc định 30 giây); đang hỏi dở thì dùng chung lượt đó. */
export function refreshLive(minAgeMs = REFRESH_MIN_MS, fetchFn: typeof fetch = fetch): Promise<LiveConfig | null> {
  if (!apiEnabled()) return Promise.resolve(null);
  if (inflight) return inflight;
  if (Date.now() - lastAsk < minAgeMs) return Promise.resolve(current);
  lastAsk = Date.now();
  inflight = loadLive(fetchFn).finally(() => { inflight = null; });
  return inflight;
}

/**
 * Hỏi /v1/live ngay, rồi mỗi everyMs và mỗi lần app trở lại foreground. Gọi lại khi đang chạy thì không dựng thêm nhịp. Trả hàm
 * dừng. store.ts gọi một lần lúc mở app thay cho `void loadLive()`.
 */
export function startLiveRefresh(everyMs = REFRESH_EVERY_MS): () => void {
  if (stopRefresh) return stopRefresh;
  if (typeof window === 'undefined' || !apiEnabled()) return () => undefined;
  void refreshLive(0);
  const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const timer = setInterval(() => { if (!hidden()) void refreshLive(0); }, everyMs);
  const onVis = () => { if (!hidden()) void refreshLive(); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('focus', onVis);
  stopRefresh = () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('focus', onVis);
    stopRefresh = null;
  };
  return stopRefresh;
}

/** Bản cấu hình live đang dùng (không gọi mạng). */
export function currentLive(): LiveConfig | null {
  return current;
}

export function liveFlag(name: string): LiveFlag | undefined {
  return current?.flags[name];
}

/** Nghe khi có bản live mới (store dựng lại nội dung, màn Sự kiện vẽ lại). Trả hàm hủy. */
export function onLive(fn: (live: LiveConfig | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Nội dung game sau khi áp lịch sự kiện admin đặt tay (không có thì trả nguyên bản). */
export function liveContent(content: GameContent): GameContent {
  return applyLiveEvents(content, current?.events ?? null);
}
