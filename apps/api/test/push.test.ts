// Push trong workerd thật qua createTestHarness (push): D1 cục bộ (0002_auth, 0009_push), KV (khóa VAPID dev tự sinh),
// route /v1/push/*, lịch trên storage và alarm của một DO dò (cùng hàm PlayerActor gọi), cron toàn server. Gửi qua fetch giả.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAllMigrations } from './d1-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { dayKey, defaultContent, freshState, idlePreview } from '@nxt/core';
import type { PlayerState, PushPrefsResponse } from '@nxt/core';
import { onlinePush } from '@nxt/data';
import type { Env } from '../src/env';
import { createDeviceKey, signGuest } from '../src/auth/device';
import { b64urlEncode } from '../src/push/b64';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const H = 3_600_000;
const vn = (s: string) => Date.parse(`${s}+07:00`);
// Alarm của DO trong workerd chạy theo đồng hồ thật: đặt alarm vào quá khứ thì workerd dời về khoảng giờ thật cộng một phút,
// nên hai ca lịch riêng dùng ngày cố định đỏ từ khi ngày đó trôi qua. Lấy mốc 00:00 giờ Việt Nam của ngày thứ ba
// kể từ hôm nay rồi cộng giờ cố định: giờ trong ngày luôn như nhau (giờ yên lặng, 08:00), alarm luôn ở tương lai.
const DAY = 24 * H;
const VN_OFF = 7 * H;
const DAY0 = Math.floor((Date.now() + VN_OFF) / DAY) * DAY - VN_OFF + 2 * DAY;
/** Giờ Việt Nam hh:mm của ngày DAY0 cộng d ngày. */
const vnAt = (d: number, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return DAY0 + d * DAY + h! * H + m! * 60_000;
};
const content = defaultContent();
let server: TestHarness;

async function db(): Promise<D1Database> {
  return (await server.getWorker<Env>().getEnv()).DB;
}

async function migrate(): Promise<void> {
  const d1 = await db();
  await applyAllMigrations(d1, ROOT);
}

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-push-test',
        main: './test/push-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', AUTH_SECRET: 'nxt-push-test-secret-0123456789abcdef', ALLOWED_ORIGINS: '', VAPID_SUBJECT: 'mailto:dev@example.com', VAPID_PUBLIC_KEY: '', FCM_PROJECT_ID: '' },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-push-test', database_id: 'nxt-push-test' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-push-test' }],
        durable_objects: { bindings: [{ name: 'PROBE', class_name: 'PushProbe' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PushProbe'] }]
      }
    }]
  });
  await server.listen();
  await migrate();
}, 60_000);

afterAll(async () => { await server?.close(); });

async function req(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: (await res.json()) as any };
}

async function guest(): Promise<{ token: string; playerId: string }> {
  const dev = await createDeviceKey();
  const ts = Date.now();
  const r = await req('POST', '/v1/auth/guest', undefined, { deviceId: dev.deviceId, publicKey: dev.publicKey, ts, sig: await signGuest(dev.keyPair.privateKey, dev.deviceId, ts) });
  expect(r.status).toBe(200);
  return { token: r.json.token, playerId: r.json.playerId };
}

/** PushSubscription như trình duyệt cấp (khóa thật để server mã hóa được). */
async function subscription(id: string): Promise<string> {
  const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer);
  return JSON.stringify({ endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, expirationTime: null, keys: { p256dh: b64urlEncode(pub), auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))) } });
}

function stateAt(lastClaimAt: number): PlayerState {
  const s = freshState(lastClaimAt);
  return { ...s, idle: { ...s.idle, lastClaimAt } };
}

describe('route /v1/push', () => {
  it('đăng ký thiết bị, lựa chọn, gỡ; VAPID dev tự sinh và giữ nguyên', async () => {
    const a = await guest();
    const p0 = await req('GET', '/v1/push/prefs', a.token);
    expect(p0.status).toBe(200);
    const r0 = p0.json as PushPrefsResponse;
    expect(r0.devices).toBe(0);
    expect(r0.prefs).toEqual(onlinePush.defaults);
    expect(r0.vapidPublicKey).toMatch(/^B[\w-]{86}$/);
    expect((await req('GET', '/v1/push/prefs', a.token)).json.vapidPublicKey).toBe(r0.vapidPublicKey);

    expect((await req('POST', '/v1/push/token', a.token, { transport: 'fcm', token: 'x', platform: 'android' })).status).toBe(400);
    const evil = JSON.stringify({ endpoint: 'https://169.254.169.254/latest', keys: { p256dh: 'a', auth: 'b' } });
    expect((await req('POST', '/v1/push/token', a.token, { transport: 'webpush', token: evil, platform: 'web' })).status).toBe(400);
    expect((await req('POST', '/v1/push/token', undefined, { transport: 'fcm', token: 'fcm-token-0123456789abcdef', platform: 'android' })).status).toBe(401);

    const sub = await subscription('dev-a');
    expect((await req('POST', '/v1/push/token', a.token, { transport: 'webpush', token: sub, platform: 'web' })).json.devices).toBe(1);
    expect((await req('POST', '/v1/push/token', a.token, { transport: 'webpush', token: sub, platform: 'web' })).json.devices).toBe(1);
    expect((await req('POST', '/v1/push/token', a.token, { transport: 'fcm', token: 'fcm-token-0123456789abcdef', platform: 'android' })).json.devices).toBe(2);

    const p1 = await req('POST', '/v1/push/prefs', a.token, { boss_new: false, idle_full: 'không phải boolean', la: true });
    expect(p1.json.prefs).toEqual({ ...onlinePush.defaults, boss_new: false });

    // Máy đổi tài khoản: token chuyển sang người mới.
    const b = await guest();
    expect((await req('POST', '/v1/push/token', b.token, { transport: 'fcm', token: 'fcm-token-0123456789abcdef', platform: 'android' })).json.devices).toBe(1);
    expect((await req('GET', '/v1/push/prefs', a.token)).json.devices).toBe(1);

    expect((await req('DELETE', '/v1/push/token', a.token, { token: sub })).json).toEqual({ ok: true });
    expect((await req('GET', '/v1/push/prefs', a.token)).json.devices).toBe(0);
  });

  it('giữ tối đa maxDevices thiết bị mới nhất', async () => {
    const a = await guest();
    for (let i = 0; i < onlinePush.maxDevices + 2; i++) {
      await req('POST', '/v1/push/token', a.token, { transport: 'fcm', token: `fcm-many-${i}-0123456789abcdef`, platform: 'android' });
    }
    expect((await req('GET', '/v1/push/prefs', a.token)).json.devices).toBe(onlinePush.maxDevices);
  });

  it('tin thử: FCM chưa cấu hình (không có FCM_PROJECT_ID, FCM_SERVICE_ACCOUNT) thì bỏ qua thiết bị, không lỗi', async () => {
    const a = await guest();
    await req('POST', '/v1/push/token', a.token, { transport: 'fcm', token: 'fcm-test-0123456789abcdef', platform: 'android' });
    const r = await req('POST', '/v1/push/test', a.token, {});
    expect(r.status).toBe(200);
    expect(r.json.devices).toBe(1);
    expect(r.json.skipped).toBe(1);
  });
});

describe('lịch riêng trên storage và alarm', () => {
  it('đặt alarm lúc treo máy đầy, gửi, lấy lượt ngày, không gửi lại cùng đợt', async () => {
    const a = await guest();
    await req('POST', '/v1/push/token', a.token, { transport: 'webpush', token: await subscription(`alarm-${a.playerId}`), platform: 'web' });
    const claim = vnAt(0, '09:00');
    const st = stateAt(claim);
    const full = claim + idlePreview(st, claim, content).capMs;

    const s1 = (await req('POST', `/test/schedule?name=${a.playerId}&now=${claim}`, undefined, { state: st })).json;
    expect(s1.alarm).toBe(full);
    expect(s1.memo.lastActive).toBe(claim);

    const f1 = (await req('POST', `/test/alarm?name=${a.playerId}&now=${full}`, undefined, { state: st })).json;
    expect(f1.sent).toEqual([`https://fcm.googleapis.com/fcm/send/alarm-${a.playerId}`]);
    expect(f1.memo.idleFor).toBe(claim);
    expect(f1.alarm).toBeNull();
    expect((await req('GET', `/test/quota?name=${a.playerId}`)).json).toEqual({ day: dayKey(full, content.economy.daily), sent: 1 });

    // Alarm chạy lại (thừa) không gửi lần hai.
    const f2 = (await req('POST', `/test/alarm?name=${a.playerId}&now=${full + 60_000}`, undefined, { state: st })).json;
    expect(f2.sent).toEqual([]);
  });

  it('tắt treo máy đầy thì gỡ alarm; tới hạn trong giờ yên lặng thì dời 08:00; hết lượt ngày thì sang sáng hôm sau', async () => {
    const a = await guest();
    await req('POST', '/v1/push/token', a.token, { transport: 'webpush', token: await subscription(`q-${a.playerId}`), platform: 'web' });
    const late = vnAt(0, '15:00');
    const st = stateAt(late);
    const full = late + idlePreview(st, late, content).capMs;
    const s1 = (await req('POST', `/test/schedule?name=${a.playerId}&now=${late}`, undefined, { state: st })).json;
    expect(s1.alarm).toBe(vnAt(1, '08:00'));
    expect(full).toBeLessThan(s1.alarm);

    await req('POST', '/v1/push/prefs', a.token, { idle_full: false });
    const s2 = (await req('POST', `/test/schedule?name=${a.playerId}&now=${late + 1000}&forget=1`, undefined, { state: st })).json;
    expect(s2.alarm).toBeNull();

    await req('POST', '/v1/push/prefs', a.token, { idle_full: true });
    // Dùng hết lượt hôm nay: alarm lúc 08:00 không gửi, dời sang 08:00 hôm sau.
    const at = vnAt(1, '08:00');
    await (await db()).prepare('update push_prefs set day = ?1, sent = ?2 where player_id = ?3').bind(dayKey(at, content.economy.daily), onlinePush.maxPerDay, a.playerId).run();
    const f = (await req('POST', `/test/alarm?name=${a.playerId}&now=${at}`, undefined, { state: st })).json;
    expect(f.sent).toEqual([]);
    expect(f.alarm).toBe(vnAt(2, '08:00'));
  });
});

describe('cron toàn server', () => {
  it('giờ yên lặng không gửi; 08:00 gửi boss mới cho người bật, chạy lại không gửi trùng, chia trang theo perRun', async () => {
    const d1 = await db();
    await d1.batch([d1.prepare('delete from push_tokens'), d1.prepare('delete from push_prefs')]);
    const users = [await guest(), await guest(), await guest()];
    for (const [i, u] of users.entries()) await req('POST', '/v1/push/token', u.token, { transport: 'webpush', token: await subscription(`bc-${i}`), platform: 'web' });
    await req('POST', '/v1/push/prefs', users[2]!.token, { boss_new: false, event_start: false });

    const quiet = (await req('POST', `/test/broadcast?now=${vn('2026-11-10T05:00:00')}`)).json;
    expect(quiet.quiet).toBe(true);
    expect(quiet.sentUrls).toEqual([]);

    const at = vn('2026-11-10T08:00:00');
    const r1 = (await req('POST', `/test/broadcast?now=${at}&perRun=1`)).json;
    const boss = r1.jobs.find((j: { key: string }) => j.key.startsWith('boss_new:'));
    expect(boss).toMatchObject({ players: 1, sent: 1, done: false });
    const r2 = (await req('POST', `/test/broadcast?now=${at + 60_000}`)).json;
    expect(r2.jobs.find((j: { key: string }) => j.key.startsWith('boss_new:'))).toMatchObject({ players: 1, sent: 1, done: true });
    const r3 = (await req('POST', `/test/broadcast?now=${at + 120_000}`)).json;
    expect(r3.jobs.find((j: { key: string }) => j.key.startsWith('boss_new:'))).toMatchObject({ players: 0, sent: 0, done: true });
    const bossUrls = [...r1.sentUrls, ...r2.sentUrls].filter((u: string) => /bc-[01]$/.test(u));
    expect(new Set(bossUrls).size).toBe(2);
    expect([...r1.sentUrls, ...r2.sentUrls, ...r3.sentUrls].filter((u: string) => u.endsWith('bc-2'))).toEqual([]);
  });
});
