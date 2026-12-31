// Trong workerd thật (createTestHarness, worker seasons-worker.ts, đồng hồ giả): PUT /v1/admin/live/seasons kiểm
// thân (chủ đề có thật, mùa từ mùa hiện tại tới 12 mùa sau, bản lễ có thật và chưa kết thúc), ghi live:events, audit, GET /v1/live trả
// nguyên; route weekly và cron giữ seasons, holidaysOff (bỏ mùa đã qua, bản lễ đã kết thúc); push mùa mới (chủ đề theo đè) và lễ
// mở (bỏ bản bị tắt) chỉ gửi một lần. Ba bản lễ thử do worker nạp thêm: le_thu_2026 (01 tới), le_thu_2027, le_hai_2027
// (10 tới). Mùa nội dung 1 05:00, mùa 2, mùa 3.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { defaultContent } from '@nxt/core';
import type { LiveConfig, LiveEvents } from '@nxt/core';
import type { EventDef } from '@nxt/data';
import { createDeviceKey, signGuest } from '../src/auth/device';
import { b64urlEncode } from '../src/push/b64';
import { broadcastJobs, broadcastText } from '../src/push/broadcast';
import { TOKEN } from './admin-harness';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = 'nxt-seasons-test';
const vn = (s: string) => Date.parse(`${s}+07:00`);
/** Thứ Ba 10:00, mùa nội dung 1. */
const T1 = vn('2026-11-17T10:00:00');
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: NAME,
        main: './test/seasons-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: {
          ENV_NAME: 'dev', AUTH_SECRET: 'nxt-seasons-test-secret-0123456789abcdef', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300',
          ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '', ALLOWED_ORIGINS: '', VAPID_SUBJECT: 'mailto:dev@example.com', VAPID_PUBLIC_KEY: '', FCM_PROJECT_ID: ''
        },
        d1_databases: [{ binding: 'DB', database_name: NAME, database_id: NAME, migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: `${NAME}-kv` }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 90_000);

afterAll(async () => { await server?.close(); });

async function req(method: string, path: string, opts: { admin?: boolean; token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (opts.admin) headers['X-Admin-Token'] = TOKEN;
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  const body = opts.body === undefined ? undefined : typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body });
  const text = await res.text();
  let json: any = text;
  try { json = text ? JSON.parse(text) : null; } catch { /* giữ chữ */ }
  return { status: res.status, json };
}

const clock = async (at: number) => expect((await req('PUT', `/test/clock?at=${at}`)).status).toBe(200);
const seasons = (body: unknown) => req('PUT', '/v1/admin/live/seasons', { admin: true, body });
const kvEvents = async (): Promise<LiveEvents> => JSON.parse((await req('GET', '/test/kv?key=live:events')).json.value) as LiveEvents;
const cron = async (at: number) => expect((await req('POST', `/test/cron?now=${at}`)).json.events).toBe('written');
const broadcast = async (at: number) => (await req('POST', `/test/broadcast?now=${at}`)).json as {
  quiet: boolean; jobs: { key: string; players: number; sent: number; done: boolean }[]; sentUrls: string[];
};

async function guestWithPush(tag: string): Promise<void> {
  const dev = await createDeviceKey();
  const ts = Date.now();
  const g = await req('POST', '/v1/auth/guest', { body: { deviceId: dev.deviceId, publicKey: dev.publicKey, ts, sig: await signGuest(dev.keyPair.privateKey, dev.deviceId, ts) } });
  expect(g.status).toBe(200);
  const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey) as ArrayBuffer);
  const sub = JSON.stringify({ endpoint: `https://fcm.googleapis.com/fcm/send/${tag}`, expirationTime: null, keys: { p256dh: b64urlEncode(pub), auth: b64urlEncode(crypto.getRandomValues(new Uint8Array(16))) } });
  expect((await req('POST', '/v1/push/token', { token: g.json.token, body: { transport: 'webpush', token: sub, platform: 'web' } })).status).toBe(200);
}

describe('PUT /v1/admin/live/seasons', () => {
  it('kiểm thân: chủ đề có thật, mùa từ mùa hiện tại tới 12 mùa sau, bản lễ có thật và chưa kết thúc; cần quyền admin', async () => {
    await clock(T1);
    expect((await req('PUT', '/v1/admin/live/seasons', { body: { seasons: { '2': 'dat_viet' } } })).status).toBeGreaterThanOrEqual(401);
    const no = async (body: unknown) => {
      const r = await seasons(body);
      expect(r.status).toBe(400);
      expect(typeof r.json.error).toBe('string');
      return r.json.error as string;
    };
    expect(await no({ seasons: { '0': 'dat_viet' } })).toContain('đã qua');
    expect(await no({ seasons: { '14': 'dat_viet' } })).toContain('xa quá');
    expect(await no({ seasons: { abc: 'dat_viet' } })).toContain('số nguyên');
    expect(await no({ seasons: { '2': 'khong_co' } })).toContain('không có chủ đề');
    expect(await no({ seasons: ['dat_viet'] })).toContain('seasons');
    expect(await no({ holidaysOff: { add: ['khong_co'] } })).toContain('Không có bản lễ');
    expect(await no({ holidaysOff: { add: ['ra_mat_na_tra'] } })).toContain('Không có bản lễ'); // sự kiện cố định không phải bản lễ
    expect(await no({ holidaysOff: { add: 'le_thu_2027' } })).toContain('danh sách');
    expect(await no({ holidaysOff: { add: ['le_thu_2027'], remove: ['le_thu_2027'] } })).toContain('vừa tắt vừa bật');
    expect(await no({})).toContain('ít nhất');
    expect(await no('[]')).toContain('object');
    expect((await seasons({ seasons: { '13': 'dat_viet' } })).status).toBe(200);
    expect((await seasons({ seasons: { '13': null } })).status).toBe(200);
  });

  it('ghi live:events, audit, GET /v1/live trả nguyên, null bỏ đè, remove bật lại, route weekly giữ phần mùa', async () => {
    await clock(T1);
    const r = await seasons({ seasons: { '2': 'dat_viet', '3': 'giang_ho' }, holidaysOff: { add: ['le_hai_2027', 'le_thu_2026', 'le_thu_2027'] } });
    expect(r.status).toBe(200);
    const cfg = r.json as LiveConfig;
    expect(cfg.events?.seasons).toEqual({ '2': 'dat_viet', '3': 'giang_ho' });
    expect(cfg.events?.holidaysOff).toEqual(['le_hai_2027', 'le_thu_2026', 'le_thu_2027']);
    expect(cfg.events?.week).toBe('2026-11-16');
    expect(cfg.events?.events.some(e => e.id === 'tich_nap')).toBe(true);

    const pub = (await req('GET', '/v1/live')).json as LiveConfig;
    expect(pub.events?.seasons).toEqual(cfg.events?.seasons);
    expect(pub.events?.holidaysOff).toEqual(cfg.events?.holidaysOff);

    const audit = (await req('GET', '/v1/admin/audit?action=live_seasons', { admin: true })).json as { rows?: any[] } | any[];
    const rows = Array.isArray(audit) ? audit : (audit.rows ?? []);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].actor).toBe('dev');

    const r2 = (await seasons({ seasons: { '3': null }, holidaysOff: { remove: ['le_thu_2027'] } })).json as LiveConfig;
    expect(r2.events?.seasons).toEqual({ '2': 'dat_viet' });
    expect(r2.events?.holidaysOff).toEqual(['le_hai_2027', 'le_thu_2026']);

    const w = (await req('PUT', '/v1/admin/live/weekly', { admin: true, body: { off: { '2026-11-23': ['tich_quay'] } } })).json as LiveConfig;
    expect(w.events?.off).toEqual({ '2026-11-23': ['tich_quay'] });
    expect(w.events?.seasons).toEqual({ '2': 'dat_viet' });
    expect(w.events?.holidaysOff).toEqual(['le_hai_2027', 'le_thu_2026']);
    const reset = (await req('POST', '/v1/admin/live/events/reset', { admin: true })).json as LiveConfig;
    expect(reset.events?.seasons).toEqual({ '2': 'dat_viet' });
    expect(reset.events?.holidaysOff).toEqual(['le_hai_2027', 'le_thu_2026']);
  });

  it('bản lễ đã kết thúc thì không tắt được', async () => {
    await clock(vn('2026-12-10T10:00:00'));
    const r = await seasons({ holidaysOff: { add: ['le_thu_2026'] } });
    expect(r.status).toBe(400);
    expect(r.json.error).toContain('đã kết thúc');
  });
});

describe('cron ghi lại live:events', () => {
  it('giữ seasons, holidaysOff; bỏ bản lễ đã kết thúc, mùa đã qua; bản lễ tắt không nằm trong events', async () => {
    await cron(vn('2026-12-10T05:00:00'));
    let v = await kvEvents();
    expect(v.seasons).toEqual({ '2': 'dat_viet' });
    expect(v.holidaysOff).toEqual(['le_hai_2027']);
    expect(v.off).toBeUndefined(); // tuần 2026-11-23 đã qua

    await cron(vn('2027-01-11T05:00:00'));
    v = await kvEvents();
    expect(v.seasons).toEqual({ '2': 'dat_viet' });
    expect(v.holidaysOff).toEqual(['le_hai_2027']);
    expect(v.events.some(e => e.id === 'le_thu_2027')).toBe(true);
    expect(v.events.some(e => e.id === 'le_hai_2027')).toBe(false);
  });
});

describe('push mùa mới và lễ mở', () => {
  it('mùa mới theo chủ đề đè, lễ mở bỏ bản bị tắt, mỗi việc gửi một lần, giờ yên lặng không gửi', async () => {
    await clock(0);
    await guestWithPush('ss-0');
    await guestWithPush('ss-1');
    // Đặt lại live:events như admin đặt từ trước mùa 2 (bài cron trên đã chạy tới tháng 1/2027).
    await req('PUT', '/test/kv?key=live:events', { body: { week: '2026-12-28', events: [], at: 0, seasons: { '2': 'dat_viet' }, holidaysOff: ['le_hai_2027'] } });

    const s0 = vn('2026-12-28T05:00:00');
    await cron(s0);
    expect((await broadcast(s0)).quiet).toBe(true);
    const r1 = await broadcast(vn('2026-12-28T08:00:00'));
    expect(r1.jobs.find(j => j.key === 'season_new:2')).toMatchObject({ players: 2, sent: 2, done: true });
    expect(r1.sentUrls.filter(u => /ss-[01]$/.test(u)).length).toBeGreaterThanOrEqual(2);
    const r2 = await broadcast(vn('2026-12-28T09:00:00'));
    expect(r2.jobs.find(j => j.key === 'season_new:2')).toMatchObject({ players: 0, sent: 0, done: true });
    const r3 = await broadcast(vn('2026-12-29T08:00:00'));
    expect(r3.jobs.some(j => j.key.startsWith('season_new:'))).toBe(false);

    const h0 = vn('2027-01-10T05:00:00');
    await cron(h0);
    const h1 = await broadcast(vn('2027-01-10T08:00:00'));
    expect(h1.jobs.find(j => j.key === 'holiday_start:le_thu_2027')).toMatchObject({ players: 2, sent: 2, done: true });
    expect(h1.jobs.some(j => j.key.includes('le_hai_2027'))).toBe(false);
    expect(h1.jobs.some(j => j.key.startsWith('event_start:le_thu_2027'))).toBe(false);
    const h2 = await broadcast(vn('2027-01-10T12:00:00'));
    expect(h2.jobs.find(j => j.key === 'holiday_start:le_thu_2027')).toMatchObject({ players: 0, sent: 0, done: true });
    const h3 = await broadcast(vn('2027-01-11T08:00:00'));
    expect(h3.jobs.some(j => j.key.startsWith('holiday_start:'))).toBe(false);
  });

  it('chữ: chủ đề mùa theo đè của admin, tên lễ, câu dự phòng khi push.vi.json chưa có', async () => {
    const content = defaultContent();
    const fake: EventDef = { id: 'le_thu_2027', kind: 'login', holiday: 'le_thu', start: '2027-01-10T05:00:00+07:00', end: '2027-01-17T05:00:00+07:00', login: [[{ item: 'vang', qty: 1 }]] };
    const shaped = { ...content, events: { ...content.events, events: [...content.events.events, fake] } };
    const live: LiveEvents = { week: '2026-12-28', events: [], at: 0, seasons: { '2': 'dat_viet' } };
    const kv = { get: async () => JSON.stringify(live) } as unknown as Pick<KVNamespace, 'get'>;
    const jobs = await broadcastJobs(vn('2026-12-28T08:00:00'), kv, shaped);
    const sj = jobs.find(j => j.key === 'season_new:2')!;
    expect(sj).toMatchObject({ kind: 'event_start', line: 'season_new', vars: { season: '2', theme: 'Mùa Đất Việt' } });
    const st = broadcastText(sj, 20261228)!;
    expect(st.title.length).toBeGreaterThan(0);
    expect(`${st.title} ${st.body}`).toMatch(/2|Đất Việt/);

    const hk = { get: async () => JSON.stringify({ ...live, events: [{ id: 'le_thu_2027', run: 'le_thu_2027@2027-01-10', startAt: vn('2027-01-10T05:00:00') }] }) } as unknown as Pick<KVNamespace, 'get'>;
    const hj = (await broadcastJobs(vn('2027-01-10T08:00:00'), hk, shaped)).find(j => j.key === 'holiday_start:le_thu_2027')!;
    expect(hj.line).toBe('holiday_start');
    const ht = broadcastText(hj, 20270110)!;
    expect(`${ht.title} ${ht.body}`).toContain(hj.vars['event']!);
    for (const t of [st, ht]) expect(`${t.title}${t.body}`).not.toMatch(/[—–]|--|\.\.\./);
  });
});
