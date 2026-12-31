// Gọi /v1/push/*. Hợp đồng ở @nxt/core net-push.ts.
// Bản cài theo nền tảng (platform/push-native.ts, push-web.ts) gọi registerPushToken, unregisterPushToken; màn Cài đặt gọi
// fetchPushPrefs, savePushPrefs và pushProvider().enable() của platform. Bấm thông báo mở màn: initPushOpen (gọi một lần lúc mở app).
import { Capacitor } from '@capacitor/core';
import type { PushKind, PushOpenData, PushPrefs, PushPrefsResponse, PushTestResponse, PushTokenBody } from '@nxt/core';
import { API_URL, ApiError, apiEnabled, authHeaders } from './api';
import { noteRoleFailure } from './role';
import type { Session } from './api';
import { currentSession } from './sync';

export type { PushKind, PushPrefs, PushPrefsResponse };

const TIMEOUT_MS = 12000;

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!apiEnabled()) throw new ApiError(0, 'Chưa có máy chủ');
  const s: Session | null = await currentSession();
  if (!s) throw new ApiError(0, 'Chưa đăng nhập được máy chủ');
  const headers: Record<string, string> = { Accept: 'application/json', ...authHeaders(s, path) };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: ctl.signal
    });
  } catch (e) {
    throw new ApiError(0, e instanceof Error ? e.message : 'Lỗi mạng');
  } finally {
    clearTimeout(timer);
  }
  let data: unknown = null;
  try { data = await res.json(); } catch { /* thân rỗng */ }
  if (!res.ok) {
    noteRoleFailure(res.status, data);
    const d = (data && typeof data === 'object' ? data : {}) as { error?: unknown };
    throw new ApiError(res.status, typeof d.error === 'string' ? d.error : `HTTP ${res.status}`);
  }
  return data as T;
}

export const fetchPushPrefs = (): Promise<PushPrefsResponse> => call('/v1/push/prefs');
export const savePushPrefs = (prefs: Partial<PushPrefs>): Promise<PushPrefsResponse> => call('/v1/push/prefs', { body: prefs });
export const registerPushToken = (body: PushTokenBody): Promise<PushPrefsResponse> => call('/v1/push/token', { body });
export const unregisterPushToken = (token: string): Promise<{ ok: true }> => call('/v1/push/token', { method: 'DELETE', body: { token } });
/** Tin thử tới máy của mình (dev, staging). */
export const sendTestPush = (kind?: PushKind): Promise<PushTestResponse> => call('/v1/push/test', { body: kind ? { kind } : {} });

// Bấm thông báo thì mở màn

/** Tham số trang khi service worker mở cửa sổ mới từ thông báo (push-sw.js). */
export const PUSH_OPEN_PARAM = 'push';

type Go = (screen: string) => void;
let goFn: Go | null = null;
let pending: string | null = null;

/** Mở màn theo dữ liệu thông báo (native và web gọi). Chưa có initPushOpen thì giữ lại chờ. */
export function openFromPush(data: Partial<PushOpenData> | null | undefined): void {
  const screen = typeof data?.screen === 'string' ? data.screen : '';
  if (!/^[a-z_]+$/.test(screen)) return;
  if (goFn) goFn(screen);
  else pending = screen;
}

/**
 * Gắn việc mở màn khi bấm thông báo. go nhận Screen của store (màn lạ thì bên gọi bỏ qua). Đọc ?push=<màn> (cửa sổ service
 * worker mở mới), nghe tin nhắn của service worker (cửa sổ đang mở), và trả màn đang chờ của native. Gọi sau khi vào game (qua màn
 * chào), trả hàm gỡ.
 */
export function initPushOpen(go: Go): () => void {
  goFn = go;
  if (typeof location !== 'undefined') {
    const q = new URLSearchParams(location.search);
    const s = q.get(PUSH_OPEN_PARAM);
    if (s) {
      q.delete(PUSH_OPEN_PARAM);
      const rest = q.toString();
      try { history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash); } catch { /* bỏ qua */ }
      openFromPush({ screen: s });
    }
  }
  if (pending) {
    const s = pending;
    pending = null;
    go(s);
  }
  const onMsg = (e: MessageEvent) => {
    const d = e.data as { type?: unknown; screen?: unknown } | null;
    if (d && d.type === 'nxt-push-open') openFromPush({ screen: typeof d.screen === 'string' ? d.screen : '' });
  };
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  sw?.addEventListener('message', onMsg);
  sw?.startMessages?.();
  // Native: nghe bấm thông báo FCM (tải lười để bản web không kéo plugin vào).
  if (Capacitor.isNativePlatform()) void import('../platform/push-native').then(m => m.listenNativePushOpen()).catch(() => undefined);
  return () => {
    sw?.removeEventListener('message', onMsg);
    if (goFn === go) goFn = null;
  };
}
