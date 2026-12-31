// Đăng nhập khách theo thiết bị ký, chạy trong workerd thật qua createTestHarness của wrangler với D1 cục bộ.
// Client giả dùng WebCrypto của Node đúng như đặc tả ở đầu src/auth/index.ts.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { Env } from '../src/env';
import { createDeviceKey, signGuest } from '../src/auth/device';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = 86_400_000;
let server: TestHarness;

async function db(): Promise<D1Database> {
  return (await server.getWorker<Env>().getEnv()).DB;
}

/** Áp mọi file migrations/*.sql theo thứ tự tên, như wrangler d1 migrations apply. */
async function migrate(): Promise<void> {
  const dir = join(ROOT, 'migrations');
  const d1 = await db();
  for (const f of (await readdir(dir)).filter(n => n.endsWith('.sql')).sort()) {
    const text = (await readFile(join(dir, f), 'utf8')).replace(/^--.*$/gm, '');
    const stmts = text.split(/;\s*(?:\n|$)/).map(s => s.trim()).filter(Boolean);
    await d1.batch(stmts.map((s: string) => d1.prepare(s)));
  }
}

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-auth-test',
        main: './test/auth-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', AUTH_SECRET: 'nxt-auth-test-secret-0123456789abcdef', ALLOWED_ORIGINS: '' },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-auth-test', database_id: 'nxt-auth-test' }]
      }
    }]
  });
  await server.listen();
  await migrate();
}, 60_000);

afterAll(async () => { await server?.close(); });

type Device = Awaited<ReturnType<typeof createDeviceKey>>;

async function guestBody(dev: Device, ts = Date.now()) {
  return { deviceId: dev.deviceId, publicKey: dev.publicKey, ts, sig: await signGuest(dev.keyPair.privateKey, dev.deviceId, ts) };
}

async function post(path: string, body?: unknown, token?: string, more: Record<string, string> = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...more };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await server.fetch(`http://api.test${path}`, { method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

async function whoami(headers: Record<string, string>) {
  const res = await server.fetch('http://api.test/v1/whoami', { headers });
  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

/** Đặt lại hạn phiên trong D1, giữ đúng định dạng cột better-auth đang ghi. */
async function setExpiry(token: string, at: number) {
  const d1 = await db();
  const row = await d1.prepare('select "expiresAt" from "session" where "token" = ?').bind(token).first<{ expiresAt: unknown }>();
  expect(row).not.toBeNull();
  const value = typeof row!.expiresAt === 'number' ? at : new Date(at).toISOString();
  await d1.prepare('update "session" set "expiresAt" = ? where "token" = ?').bind(value, token).run();
}

describe('đăng nhập khách theo thiết bị ký', () => {
  it('trả token, token dùng được qua requireSession, phiên 30 ngày', async () => {
    const dev = await createDeviceKey();
    const r = await post('/v1/auth/guest', await guestBody(dev));
    expect(r.status).toBe(200);
    expect(typeof r.json.token).toBe('string');
    expect(typeof r.json.playerId).toBe('string');
    expect(r.json.expiresAt - Date.now()).toBeGreaterThan(29 * DAY);
    expect(r.json.expiresAt - Date.now()).toBeLessThanOrEqual(30 * DAY);

    const me = await whoami({ authorization: `Bearer ${r.json.token}` });
    expect(me.status).toBe(200);
    expect(me.json.playerId).toBe(r.json.playerId);

    const d1 = await db();
    const device = await d1.prepare('select "userId", "publicKey" from "guest_device" where "id" = ?').bind(dev.deviceId).first<{ userId: string; publicKey: string }>();
    expect(device).toEqual({ userId: r.json.playerId, publicKey: dev.publicKey });
    const user = await d1.prepare('select "isGuest" from "user" where "id" = ?').bind(r.json.playerId).first<{ isGuest: number }>();
    expect(user?.isGuest).toBe(1);
  });

  it('cùng thiết bị đăng nhập lại ra cùng playerId, token mới; thiết bị khác ra playerId khác', async () => {
    const dev = await createDeviceKey();
    const a = await post('/v1/auth/guest', await guestBody(dev));
    const b = await post('/v1/auth/guest', await guestBody(dev, Date.now() + 1));
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.json.playerId).toBe(a.json.playerId);
    expect(b.json.token).not.toBe(a.json.token);
    const other = await post('/v1/auth/guest', await guestBody(await createDeviceKey()));
    expect(other.json.playerId).not.toBe(a.json.playerId);
  });

  it('chữ ký sai bị từ chối', async () => {
    const dev = await createDeviceKey();
    const body = await guestBody(dev);
    // Ký đúng nhưng đổi ts sau khi ký.
    const tampered = await post('/v1/auth/guest', { ...body, ts: body.ts + 1 });
    expect(tampered.status).toBe(401);
    expect(tampered.json.code).toBe('bad_signature');
    // Khóa khác ký thay cho deviceId này.
    const thief = await createDeviceKey();
    const forged = { ...body, sig: await signGuest(thief.keyPair.privateKey, dev.deviceId, body.ts) };
    expect((await post('/v1/auth/guest', forged)).json.code).toBe('bad_signature');
    // Khóa công khai khác với khóa sinh ra deviceId.
    const swapped = { ...(await guestBody(thief, body.ts)), deviceId: dev.deviceId };
    expect((await post('/v1/auth/guest', swapped)).json.code).toBe('bad_signature');
    // Thân sai hình dạng.
    const bad = await post('/v1/auth/guest', { deviceId: 'abc', ts: 1, sig: 'x' });
    expect(bad.status).toBe(400);
    expect(bad.json.code).toBe('bad_request');
  });

  it('giờ lệch quá 5 phút bị từ chối kèm serverNow; ký lại theo serverNow thì vào được', async () => {
    const dev = await createDeviceKey();
    const r = await post('/v1/auth/guest', await guestBody(dev, Date.now() - 10 * 60_000));
    expect(r.status).toBe(401);
    expect(r.json.code).toBe('clock_skew');
    expect(Math.abs(r.json.serverNow - Date.now())).toBeLessThan(60_000);
    const ok = await post('/v1/auth/guest', await guestBody(dev, r.json.serverNow + 1));
    expect(ok.status).toBe(200);
  });

  it('gửi lại đúng yêu cầu cũ (phát lại) bị từ chối', async () => {
    const dev = await createDeviceKey();
    const body = await guestBody(dev);
    expect((await post('/v1/auth/guest', body)).status).toBe(200);
    const again = await post('/v1/auth/guest', body);
    expect(again.status).toBe(401);
    expect(again.json.code).toBe('replay');
  });

  it('token sai, thiếu, hết hạn đều 401', async () => {
    expect((await whoami({})).status).toBe(401);
    expect((await whoami({ authorization: 'Bearer khong-phai-token-that-0000' })).status).toBe(401);
    const r = await post('/v1/auth/guest', await guestBody(await createDeviceKey()));
    // Chưa dùng lần nào nên chưa nằm trong bộ nhớ đệm của isolate.
    await setExpiry(r.json.token, Date.now() - 1000);
    const me = await whoami({ authorization: `Bearer ${r.json.token}` });
    expect(me.status).toBe(401);
    expect(me.json.code).toBe('unauthorized');
    expect((await post('/v1/auth/refresh', undefined, r.json.token)).status).toBe(401);
  });

  it('refresh dời hạn về now + 30 ngày, giữ token và playerId', async () => {
    const r = await post('/v1/auth/guest', await guestBody(await createDeviceKey()));
    await setExpiry(r.json.token, Date.now() + DAY);
    const f = await post('/v1/auth/refresh', undefined, r.json.token);
    expect(f.status).toBe(200);
    expect(f.json.token).toBe(r.json.token);
    expect(f.json.playerId).toBe(r.json.playerId);
    expect(f.json.expiresAt - Date.now()).toBeGreaterThan(29 * DAY);
    expect((await whoami({ authorization: `Bearer ${f.json.token}` })).json.playerId).toBe(r.json.playerId);
    expect((await post('/v1/auth/refresh')).status).toBe(401);
  });

  it('ENV_NAME dev nhận X-Dev-Player', async () => {
    const me = await whoami({ 'X-Dev-Player': 'abc' });
    expect(me.status).toBe(200);
    expect(me.json.playerId).toBe('dev_abc');
  });
});

describe('IP phiên', () => {
  it('ghi CF-Connecting-IP vào session.ipAddress, Chợ Phiên và giới thiệu dùng để nhận ra cùng mạng', async () => {
    const dev = await createDeviceKey();
    expect((await post('/v1/auth/guest', await guestBody(dev), undefined, { 'CF-Connecting-IP': '203.0.113.7' })).status).toBe(200);
    const row = await (await db()).prepare('SELECT s."ipAddress" AS ip FROM "session" s JOIN "guest_device" d ON d."userId" = s."userId" WHERE d."id" = ?').bind(dev.deviceId).first<{ ip: string }>();
    expect(row?.ip).toBe('203.0.113.7');
  });
});
