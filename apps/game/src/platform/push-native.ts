// FCM qua @capacitor/push-notifications. Android cần google-services.json trong
// android/app, iOS cần AppDelegate đổi token APNs sang token FCM.
//   enable():  xin quyền (Android 13 trở lên hỏi POST_NOTIFICATIONS), tạo kênh nxt_default (Android), register() rồi chờ token,
//              gửi /v1/push/token. Lần sau mở app gọi lại cũng được (token đổi thì server làm mới).
//   disable(): gỡ token ở server rồi unregister().
//   Bấm thông báo: listenNativePushOpen (net/push.ts initPushOpen tự gọi) mở màn theo data.screen của tin FCM.
import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import type { PushProvider } from './types';
import { openFromPush, registerPushToken, unregisterPushToken } from '../net/push';

/** Trùng ANDROID_CHANNEL ở apps/api/src/push/fcm.ts. */
export const PUSH_CHANNEL = 'nxt_default';
const TOKEN_KEY = 'nxt-push-fcm';
const REGISTER_TIMEOUT_MS = 15000;

let openListening = false;

/** Nghe bấm thông báo (plugin giữ sự kiện lúc mở lạnh tới khi có người nghe). Gọi nhiều lần không sao. */
export function listenNativePushOpen(): void {
  if (openListening || !Capacitor.isNativePlatform()) return;
  openListening = true;
  void PushNotifications.addListener('pushNotificationActionPerformed', a => {
    openFromPush(a.notification.data as { screen?: string } | undefined);
  });
}

function savedToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

function saveToken(t: string | null): void {
  try { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); } catch { /* bỏ qua */ }
}

/** register() rồi chờ token (sự kiện registration), lỗi hay quá giờ thì null. */
async function obtainToken(): Promise<string | null> {
  return new Promise(resolve => {
    let done = false;
    const handles: Array<Promise<{ remove: () => Promise<void> }>> = [];
    const finish = (v: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      for (const h of handles) void h.then(x => x.remove());
      resolve(v);
    };
    const timer = setTimeout(() => finish(null), REGISTER_TIMEOUT_MS);
    handles.push(PushNotifications.addListener('registration', t => finish(t.value || null)));
    handles.push(PushNotifications.addListener('registrationError', e => { console.warn('push: đăng ký lỗi', e.error); finish(null); }));
    PushNotifications.register().catch(() => finish(null));
  });
}

async function enable(): Promise<boolean> {
  listenNativePushOpen();
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await PushNotifications.requestPermissions();
  if (perm.receive !== 'granted') return false;
  if (Capacitor.getPlatform() === 'android') {
    await PushNotifications.createChannel({ id: PUSH_CHANNEL, name: 'Thông báo trong game', description: 'Treo máy đầy, công tác về, boss mới, sự kiện', importance: 3, visibility: 1 }).catch(() => undefined);
  }
  const token = await obtainToken();
  if (!token) return false;
  const platform = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
  try {
    await registerPushToken({ transport: 'fcm', token, platform });
  } catch (e) {
    console.warn('push: server không nhận token', e);
    return false;
  }
  const old = savedToken();
  if (old && old !== token) void unregisterPushToken(old).catch(() => undefined);
  saveToken(token);
  return true;
}

async function disable(): Promise<void> {
  const t = savedToken();
  if (t) await unregisterPushToken(t).catch(() => undefined);
  saveToken(null);
  await PushNotifications.unregister().catch(() => undefined);
}

const provider: PushProvider = { id: 'fcm', supported: () => true, enable, disable };

export function nativePush(): PushProvider | null {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('PushNotifications')) return null;
  return provider;
}
