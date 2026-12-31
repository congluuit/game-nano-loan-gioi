// Gửi thông báo đẩy (task push giữ push/**): FCM HTTP v1 (fcm.ts) và web push (webpush.ts, VAPID ở vapid.ts).
// Token hỏng (404, 410, UNREGISTERED) thì gỡ khỏi D1. Kênh chưa cấu hình (thiếu FCM_PROJECT_ID, FCM_SERVICE_ACCOUNT hay khóa VAPID)
// thì bỏ qua thiết bị của kênh đó, không lỗi.
import type { PushKind } from '@nxt/core';
import { onlinePush } from '@nxt/data';
import type { Env } from '../env';
import { fcmAccessToken, parseServiceAccount, sendFcm } from './fcm';
import { listDevices, removeDead } from './store';
import type { PushDevice } from './store';
import { getVapid } from './vapid';
import { parseSubscription, sendWebPush } from './webpush';
import type { FetchFn, SendOutcome } from './webpush';

export interface PushMessage {
  kind: PushKind;
  title: string;
  body: string;
  /** Mở màn nào khi bấm (Screen của game; online/push.json screens). */
  screen?: string;
  /** Nhóm thay tin cũ trên khay (mặc định theo kind). */
  tag?: string;
}

export interface SendDeps {
  fetch?: FetchFn;
  now?: number;
}

/** Nội dung web push (push-sw.js đọc). */
export interface WebPushPayload { title: string; body: string; kind: PushKind; screen: string; tag: string }

export interface SendReport { sent: number; dead: number; failed: number; skipped: number }

/** Gửi một tin tới danh sách thiết bị, xóa token chết. */
export async function sendToDevices(env: Env, devices: PushDevice[], msg: PushMessage, deps: SendDeps = {}): Promise<SendReport> {
  const rep: SendReport = { sent: 0, dead: 0, failed: 0, skipped: 0 };
  if (!devices.length) return rep;
  const screen = msg.screen ?? onlinePush.screens[msg.kind] ?? 'home';
  const tag = msg.tag ?? `nxt-${msg.kind}`;
  const ttl = onlinePush.ttlSeconds[msg.kind] ?? 21600;
  const now = deps.now ?? Date.now();

  const sa = env.FCM_PROJECT_ID || env.FCM_SERVICE_ACCOUNT ? parseServiceAccount(env.FCM_SERVICE_ACCOUNT) : null;
  const projectId = env.FCM_PROJECT_ID || sa?.project_id || '';
  let fcmToken: string | null = null;
  const needFcm = devices.some(d => d.transport === 'fcm');
  if (needFcm && sa && projectId) {
    try { fcmToken = await fcmAccessToken(sa, { fetch: deps.fetch, now }); }
    catch (e) { console.error(e instanceof Error ? e.message : String(e)); }
  }
  const vapid = devices.some(d => d.transport === 'webpush') ? await getVapid(env) : null;
  const payload: WebPushPayload = { title: msg.title, body: msg.body, kind: msg.kind, screen, tag };

  const dead: string[] = [];
  await Promise.all(devices.map(async d => {
    let out: SendOutcome | 'skip' = 'skip';
    try {
      if (d.transport === 'fcm' && fcmToken) {
        out = await sendFcm(projectId, fcmToken, d.token, { title: msg.title, body: msg.body, data: { kind: msg.kind, screen }, ttlSeconds: ttl, collapse: tag }, { fetch: deps.fetch });
      } else if (d.transport === 'webpush' && vapid) {
        const sub = parseSubscription(d.token);
        out = sub ? await sendWebPush(sub, JSON.stringify(payload), vapid, ttl, { fetch: deps.fetch, now, topic: tag }) : 'dead';
      }
    } catch (e) {
      console.error(`push ${d.transport}: ${e instanceof Error ? e.message : String(e)}`);
      out = 'error';
    }
    if (out === 'ok') rep.sent++;
    else if (out === 'dead') { rep.dead++; dead.push(d.tokenKey); }
    else if (out === 'error') rep.failed++;
    else rep.skipped++;
  }));
  if (dead.length) await removeDead(env.DB, dead);
  return rep;
}

/** Gửi tới mọi thiết bị của người chơi, trả số thiết bị đã gửi được. Không kiểm lựa chọn, giờ yên lặng hay lượt trong ngày. */
export async function sendPush(env: Env, playerId: string, msg: PushMessage, deps: SendDeps = {}): Promise<number> {
  const devices = await listDevices(env.DB, playerId);
  return (await sendToDevices(env, devices, msg, deps)).sent;
}
