// Báo lỗi client về Worker. Hợp đồng ở @nxt/core net-errors.ts, giới hạn ở @nxt/data
// online/errors.json. Không dịch vụ ngoài: POST /v1/errors, server gom theo dấu vân tay, admin xem ở tab Lỗi.
// initErrorReporting() (main.tsx gọi một lần, trước mọi thứ) gắn:
//   window 'error'              lỗi script không bắt (kể cả lỗi render React 19 không có ErrorBoundary, React báo qua window)
//   'unhandledrejection'        promise bị từ chối không ai bắt
//   fetch tới API trả 5xx       kind 'net' (lỗi mạng thường như mất sóng không báo: offline là chuyện bình thường của game)
// reportError(kind, err, screen?) cho chỗ bắt tay: ErrorBoundary ('react'), Pixi ('pixi'), lớp mạng ('net').
// Chống bão: gộp trùng trong phiên (cùng kind, message, khung stack đầu chỉ gửi một bản kèm count), tối đa clientPerMinute lỗi
// khác nhau mỗi phút và clientMaxPerSession lần gửi mỗi phiên, máy offline thì bỏ. Gom lô clientFlushMs rồi gửi; lúc ẩn trang
// gửi ngay bằng fetch keepalive (có phiên, kèm Bearer) hoặc sendBeacon text/plain (không phiên, khỏi preflight CORS).
import { Capacitor } from '@capacitor/core';
import type { ClientErrorKind, ClientErrorReport } from '@nxt/core';
import { onlineErrors } from '@nxt/data';
import { API_URL, apiEnabled, authHeaders } from './api';
import { SESSION_KEY } from './sync';

const ANON_KEY = 'nxt-anon';
const MINUTE = 60_000;

interface Entry {
  report: ClientErrorReport;
  /** Số lần gặp chưa gửi. */
  pending: number;
}

const seen = new Map<string, Entry>();
let order: string[] = [];
let sentThisSession = 0;
let minuteStart = 0;
let newThisMinute = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let sending = false;
let screenOf: () => string | undefined = () => undefined;

// Nhận diện máy, build, phiên

function store(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

/** Id cài đặt ngẫu nhiên, chung khóa với net/track.ts. */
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

let buildCache: string | null = null;
/** Build: VITE_APP_VERSION nếu bước build đặt, không thì hash của chunk index (index-<hash>.js), bản dev là "dev". */
export function buildId(): string {
  if (buildCache !== null) return buildCache;
  let b = String((import.meta.env as Record<string, unknown>).VITE_APP_VERSION ?? '').trim();
  if (!b && typeof document !== 'undefined') {
    for (const s of Array.from(document.querySelectorAll<HTMLScriptElement>('script[src]'))) {
      const m = /\/index[-.]([A-Za-z0-9_-]{6,})\.js/.exec(s.src);
      if (m) { b = m[1]!; break; }
    }
  }
  if (!b) b = import.meta.env.DEV ? 'dev' : '';
  buildCache = b.replace(/[^A-Za-z0-9._+-]/g, '').slice(0, 64);
  return buildCache;
}

function platform(): ClientErrorReport['platform'] {
  try {
    const p = Capacitor.getPlatform();
    return p === 'android' || p === 'ios' ? p : 'web';
  } catch {
    return 'web';
  }
}

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;

// Ghi nhận

function toParts(err: unknown): { message: string; stack: string } {
  if (err instanceof Error) {
    return { message: `${err.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err.message || String(err)}`, stack: err.stack ?? '' };
  }
  if (typeof err === 'string') return { message: err, stack: '' };
  if (err && typeof err === 'object') {
    const o = err as { message?: unknown; stack?: unknown };
    if (typeof o.message === 'string') return { message: o.message, stack: typeof o.stack === 'string' ? o.stack : '' };
    try { return { message: JSON.stringify(err).slice(0, onlineErrors.maxMessage), stack: '' }; } catch { /* vòng tham chiếu */ }
  }
  return { message: String(err), stack: '' };
}

/** Khung stack đầu tiên (sau dòng message) dùng làm khóa gộp trùng. */
function firstFrame(stack: string): string {
  for (const line of stack.split('\n')) {
    const t = line.trim();
    if (/^at\s|@/.test(t)) return t.replace(/:\d+(\)?)$/, '$1');
  }
  return '';
}

/** Lỗi trình duyệt vô hại hay không do game (tiện ích trình duyệt, ResizeObserver) thì không báo. */
function ignorable(message: string, stack: string): boolean {
  if (/ResizeObserver loop/i.test(message)) return true;
  if (/^Script error\.?$/i.test(message) && !stack) return true;
  if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(stack)) return true;
  return false;
}

/** Ghi một lỗi. Không có backend, offline, lỗi vô hại hoặc đã quá trần thì bỏ. */
export function reportError(kind: ClientErrorKind, err: unknown, screen?: string): void {
  try {
    if (!apiEnabled() || !online()) return;
    const { message: rawMsg, stack: rawStack } = toParts(err);
    const message = rawMsg.trim().slice(0, onlineErrors.maxMessage);
    if (!message) return;
    const stack = rawStack.slice(0, onlineErrors.maxStack);
    if (ignorable(message, stack)) return;
    if (import.meta.env.DEV) console.debug('[báo lỗi]', kind, message);
    const key = `${kind}\n${message}\n${firstFrame(stack)}`;
    const old = seen.get(key);
    if (old) {
      old.pending += 1;
      schedule();
      return;
    }
    const now = Date.now();
    if (now - minuteStart >= MINUTE) { minuteStart = now; newThisMinute = 0; }
    if (newThisMinute >= onlineErrors.clientPerMinute || sentThisSession >= onlineErrors.clientMaxPerSession) return;
    newThisMinute += 1;
    const report: ClientErrorReport = { kind, message, at: now, build: buildId(), platform: platform() };
    if (stack) report.stack = stack;
    const sc = (screen ?? screenOf())?.slice(0, onlineErrors.maxScreen);
    if (sc) report.screen = sc;
    seen.set(key, { report, pending: 1 });
    order.push(key);
    // Bộ nhớ gộp trùng có trần: quên khóa cũ nhất đã gửi xong.
    if (order.length > 300) {
      const drop = order.findIndex(k => (seen.get(k)?.pending ?? 0) === 0);
      if (drop >= 0) { seen.delete(order[drop]!); order.splice(drop, 1); }
    }
    schedule();
  } catch {
    /* báo lỗi không bao giờ được làm hỏng game */
  }
}

// Gửi

function schedule(): void {
  if (timer !== null) return;
  timer = setTimeout(() => {
    timer = null;
    void flushErrors();
  }, onlineErrors.clientFlushMs);
}

function takeBatch(): ClientErrorReport[] {
  const out: ClientErrorReport[] = [];
  for (const k of order) {
    const e = seen.get(k);
    if (!e || e.pending === 0) continue;
    if (sentThisSession >= onlineErrors.clientMaxPerSession) { e.pending = 0; continue; }
    const r: ClientErrorReport = { ...e.report, count: e.pending };
    // Đã lặp lại thì lần gặp cuối là bây giờ (gần đúng, sai lệch tối đa một lần chờ gom lô).
    if (r.count !== 1) r.at = Date.now();
    out.push(r);
    e.pending = 0;
    sentThisSession += 1;
    if (out.length >= onlineErrors.maxBatch) break;
  }
  return out;
}

/** Gửi ngay những gì đang chờ. beacon: đang ẩn hoặc đóng trang. Lỗi gửi thì bỏ, không thử lại. */
export async function flushErrors(beacon = false): Promise<void> {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  if (!apiEnabled() || sending) return;
  if (!online()) { for (const e of seen.values()) e.pending = 0; return; }
  sending = true;
  try {
    const url = `${API_URL}/v1/errors`;
    const token = sessionToken();
    for (let batch = takeBatch(); batch.length > 0; batch = takeBatch()) {
      const body = JSON.stringify({ anon: anonId(), errors: batch });
      if (beacon && !token && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        try { navigator.sendBeacon(url, new Blob([body], { type: 'text/plain' })); } catch { /* bỏ */ }
        continue;
      }
      const headers: Record<string, string> = { 'Content-Type': token ? 'application/json' : 'text/plain' };
      if (token) Object.assign(headers, authHeaders({ token }, '/v1/errors'));
      const req = rawFetch(url, { method: 'POST', headers, body, keepalive: true }).catch(() => undefined);
      if (!beacon) await req;
    }
  } finally {
    sending = false;
  }
}

// Gắn nghe

let rawFetch: typeof fetch = (...a) => fetch(...a);

/** Bọc fetch: request tới API trả 5xx thì báo 'net' (trừ chính /v1/errors và /v1/track để khỏi vòng lặp). */
function watchFetch(): void {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
  const orig = window.fetch.bind(window);
  rawFetch = orig;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await orig(input, init);
    try {
      if (res.status >= 500) {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.startsWith(`${API_URL}/v1/`) && !/\/v1\/(errors|track)\b/.test(url)) {
          const path = url.slice(API_URL.length).split('?')[0];
          const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
          reportError('net', `HTTP ${res.status} ${method} ${path}`);
        }
      }
    } catch { /* bỏ */ }
    return res;
  };
}

/** Gắn nghe lỗi toàn cục. Gọi một lần lúc mở app; gọi lại không sao. Không có backend thì không làm gì. */
export function initErrorReporting(): void {
  if (started || typeof window === 'undefined' || !apiEnabled()) return;
  started = true;
  window.addEventListener('error', e => {
    // Lỗi tải tài nguyên (img, script) không có e.error và target không phải window: bỏ, mạng chập chờn là chuyện thường.
    if (e.target && e.target !== window) return;
    const err = e.error ?? (e.message ? Object.assign(new Error(e.message), { stack: e.filename ? `at ${e.filename}:${e.lineno}:${e.colno}` : '' }) : null);
    if (err) reportError('error', err);
  });
  window.addEventListener('unhandledrejection', e => reportError('unhandledrejection', e.reason ?? 'Promise bị từ chối không lý do'));
  watchFetch();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushErrors(true);
  });
  window.addEventListener('pagehide', () => void flushErrors(true));
  // Màn đang mở đọc từ store khi đã nạp (nạp lười để báo lỗi không kéo store vào lúc khởi động và tránh vòng import).
  void import('../app/store').then(
    m => { screenOf = () => m.useGame.getState().screen; },
    () => undefined
  );
}

/** Chỉ cho test: xóa trạng thái. */
export function resetErrorReportingForTest(): void {
  seen.clear();
  order = [];
  sentThisSession = 0;
  minuteStart = 0;
  newThisMinute = 0;
  if (timer !== null) { clearTimeout(timer); timer = null; }
}
