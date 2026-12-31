// Gửi sự kiện số liệu. Chỉ các việc server không thấy: bỏ qua trận, xem hết trận,
// xuất clip, độ dài phiên (tự đo ở đây). Danh sách và ý nghĩa tags, values khớp EVENT_SCHEMA của apps/api/src/analytics.ts.
// Gom lô trong bộ nhớ, gửi POST /v1/track mỗi FLUSH_MS hoặc khi đủ FLUSH_AT sự kiện, và lúc ẩn trang (có phiên thì fetch
// keepalive kèm Bearer, không có thì navigator.sendBeacon với text/plain để khỏi preflight). Không có backend hoặc máy
// đang offline thì bỏ lô, không lưu lại, không thử lại: số liệu không đáng làm chậm game.
// Chỗ gọi (bước ghép gắn):
//   trackEvent('battle_skip', [mode], [giây đã xem, độ dài trận, ải])       nút Bỏ qua trận
//   trackEvent('battle_watch_full', [mode], [độ dài trận, ải])              trận chạy đến màn kết quả không bỏ qua
//   trackEvent('clip_export', [format, 'save' | 'share'], [giây])           Rạp chiếu xuất clip xong
//   session_length tự ghi lúc ẩn trang, chỉ cần gọi startTracking() một lần lúc mở app.
import { API_URL, apiEnabled, authHeaders } from './api';
import { SESSION_KEY } from './sync';

export type TrackName = 'battle_skip' | 'battle_watch_full' | 'clip_export' | 'session_length';

interface QueuedEvent { name: TrackName; tags?: string[]; values?: number[] }

export const FLUSH_MS = 30_000;
export const FLUSH_AT = 20;
/** Khớp MAX_BATCH của routes/track.ts. */
export const MAX_BATCH = 50;
const MAX_QUEUE = 200;
const ANON_KEY = 'nxt-anon';
/** Phiên ngắn hơn chừng này (giây) không ghi (chuyển tab thoáng qua). */
const MIN_SESSION_SEC = 5;

let queue: QueuedEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let visibleSince = 0;

function store(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Id cài đặt ngẫu nhiên (không gắn với thiết bị hay tài khoản), dùng khi chưa có phiên. */
function anonId(): string {
  const s = store();
  try {
    const old = s?.getItem(ANON_KEY);
    if (old && /^[A-Za-z0-9_-]{8,64}$/.test(old)) return old;
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    const id = Array.from(bytes, b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join('');
    s?.setItem(ANON_KEY, id);
    return id;
  } catch {
    return 'anon_nostore';
  }
}

/** Token phiên đọc thẳng từ localStorage (lúc ẩn trang không kịp chờ Syncer). */
function sessionToken(): string | null {
  try {
    const raw = store()?.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown };
    return typeof s.token === 'string' && typeof s.expiresAt === 'number' && s.expiresAt > Date.now() ? s.token : null;
  } catch {
    return null;
  }
}

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

function schedule(): void {
  if (timer !== null || queue.length === 0) return;
  timer = setTimeout(() => {
    timer = null;
    void flushTrack();
  }, FLUSH_MS);
}

/** Ghi một sự kiện vào lô. Offline (không backend) thì không làm gì. */
export function trackEvent(name: TrackName, tags?: string[], values?: number[]): void {
  if (!apiEnabled()) return;
  const e: QueuedEvent = { name };
  if (tags && tags.length) e.tags = tags.map(t => String(t).slice(0, 64)).slice(0, 6);
  if (values && values.length) e.values = values.map(v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0)).slice(0, 6);
  queue.push(e);
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  if (queue.length >= FLUSH_AT) void flushTrack();
  else schedule();
}

function takeBatch(): QueuedEvent[] {
  const batch = queue.slice(0, MAX_BATCH);
  queue = queue.slice(MAX_BATCH);
  return batch;
}

/** Gửi ngay những gì đang chờ. beacon: đang ẩn hoặc đóng trang. Lỗi thì bỏ lô. */
export async function flushTrack(beacon = false): Promise<void> {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  if (!apiEnabled() || queue.length === 0) return;
  if (!online()) { queue = []; return; }
  const url = `${API_URL}/v1/track`;
  const token = sessionToken();
  while (queue.length > 0) {
    const body = JSON.stringify({ anon: anonId(), events: takeBatch() });
    if (beacon && !token && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      try { navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' })); } catch { /* bỏ */ }
      continue;
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) Object.assign(headers, authHeaders({ token }, '/v1/track'));
    const req = fetch(url, { method: 'POST', headers, body, keepalive: beacon }).catch(() => undefined);
    if (!beacon) await req;
  }
}

function onHidden(): void {
  if (visibleSince > 0) {
    const sec = Math.round((Date.now() - visibleSince) / 1000);
    visibleSince = 0;
    if (sec >= MIN_SESSION_SEC) trackEvent('session_length', [platform()], [sec]);
  }
  void flushTrack(true);
}

function platform(): string {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  return 'web';
}

/** Gắn nghe ẩn hiện trang để đo độ dài phiên và gửi lô lúc rời. Gọi một lần lúc mở app; gọi lại không sao. */
export function startTracking(): void {
  if (started || typeof document === 'undefined' || !apiEnabled()) return;
  started = true;
  visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') onHidden();
    else if (visibleSince === 0) visibleSince = Date.now();
  });
  window.addEventListener('pagehide', onHidden);
}
