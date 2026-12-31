// Web push của PWA (service worker xử lý ở public/push-sw.js).
// Chọn service worker để đăng ký push:
//   - Có service worker của PWA đang điều khiển trang (bản build, vite-plugin-pwa nạp push-sw.js bằng importScripts): dùng nó.
//   - Không có (bản dev vite, PWA chưa cài xong): đăng ký riêng public/push-sw.js với scope <base>push-sw/ để không đụng app shell.
// Khóa công khai VAPID lấy từ GET /v1/push/prefs (bản dev server tự sinh). iOS chỉ có web push khi PWA đã thêm vào màn hình chính
// (iOS 16.4 trở lên), nên supported() false ở Safari thường.
import type { PushProvider } from './types';
import { fetchPushPrefs, registerPushToken, unregisterPushToken } from '../net/push';

const SUB_KEY = 'nxt-push-web';

function base(): string {
  const b = (import.meta.env?.BASE_URL as string | undefined) ?? '/';
  return b.endsWith('/') ? b : `${b}/`;
}

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

function standalone(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

export function webPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return false;
  if (!window.isSecureContext) return false;
  return !isIos() || standalone();
}

function keyBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b + '='.repeat((4 - (b.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

/** Service worker dùng cho push (xem đầu file). */
async function pushRegistration(): Promise<ServiceWorkerRegistration> {
  const sw = navigator.serviceWorker;
  if (sw.controller) {
    const reg = await sw.getRegistration();
    if (reg?.active) return reg;
  }
  const scope = `${base()}push-sw/`;
  const own = await sw.getRegistration(scope);
  const reg = own ?? (await sw.register(`${base()}push-sw.js`, { scope }));
  if (reg.active) return reg;
  // Chờ bản vừa đăng ký kích hoạt (PushManager.subscribe cần service worker đang chạy).
  await new Promise<void>(resolve => {
    const w = reg.installing ?? reg.waiting;
    if (!w) return resolve();
    w.addEventListener('statechange', () => { if (w.state === 'activated') resolve(); });
  });
  return reg;
}

async function currentSub(): Promise<PushSubscription | null> {
  const regs = await navigator.serviceWorker.getRegistrations();
  for (const r of regs) {
    const s = await r.pushManager.getSubscription();
    if (s) return s;
  }
  return null;
}

async function enable(): Promise<boolean> {
  if (!webPushSupported()) return false;
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') return false;
  const { vapidPublicKey } = await fetchPushPrefs();
  if (!vapidPublicKey) return false;
  const key = keyBytes(vapidPublicKey);
  const reg = await pushRegistration();
  let sub = await reg.pushManager.getSubscription();
  // Server đổi khóa VAPID thì đăng ký cũ không nhận được nữa: gỡ rồi đăng ký lại.
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await unregisterPushToken(JSON.stringify(sub)).catch(() => undefined);
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await registerPushToken({ transport: 'webpush', token: JSON.stringify(sub), platform: 'web' });
  try { localStorage.setItem(SUB_KEY, sub.endpoint); } catch { /* bỏ qua */ }
  return true;
}

async function disable(): Promise<void> {
  if (!webPushSupported()) return;
  const sub = await currentSub();
  if (sub) {
    await unregisterPushToken(JSON.stringify(sub)).catch(() => undefined);
    await sub.unsubscribe().catch(() => false);
  }
  try { localStorage.removeItem(SUB_KEY); } catch { /* bỏ qua */ }
}

/** Đã bật trên máy này (có đăng ký và quyền). Màn Cài đặt dùng để vẽ công tắc. */
export async function webPushEnabled(): Promise<boolean> {
  if (!webPushSupported() || Notification.permission !== 'granted') return false;
  return (await currentSub()) !== null;
}

/**
 * Gọi lúc mở app: người chơi đã bật thì gửi lại đăng ký hiện tại cho server (trình duyệt có thể đổi endpoint, server
 * xóa đăng ký chết khi gửi lỗi 410). Không hỏi quyền.
 */
export async function webPushResync(): Promise<void> {
  try {
    if (await webPushEnabled()) await enable();
  } catch { /* lần sau */ }
}

const provider: PushProvider = { id: 'webpush', supported: webPushSupported, enable, disable };

export function webPush(): PushProvider | null {
  return webPushSupported() ? provider : null;
}
