// Đăng ký, đăng nhập bằng tên tài khoản và mật khẩu (src/auth/password.ts), chạy trong workerd thật như auth.test.ts.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { Env } from '../src/env';
import { createDeviceKey, signGuest } from '../src/auth/device';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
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
        name: 'nxt-password-test',
        main: './test/auth-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', AUTH_SECRET: 'nxt-password-test-secret-0123456789abcdef', ALLOWED_ORIGINS: '' },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-password-test', database_id: 'nxt-auth-test' }]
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

async function post(path: string, body?: unknown, token?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await server.fetch(`http://api.test${path}`, { method: 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

async function whoami(headers: Record<string, string>) {
  const res = await server.fetch('http://api.test/v1/whoami', { headers });
  return { status: res.status, json: (await res.json()) as Record<string, any> };
}

let seq = 0;
const uname = () => `tk_${Date.now().toString(36)}_${seq++}`;

describe('tên tài khoản và mật khẩu', () => {
  it('đăng ký không phiên tạo tài khoản mới, đăng nhập lại ra cùng người chơi', async () => {
    const u = uname();
    const reg = await post('/v1/auth/password/register', { username: u.toUpperCase(), password: 'matkhau123' });
    expect(reg.status).toBe(200);
    expect(reg.json.switched).toBe(true);
    expect(reg.json.username).toBe(u);
    expect((await whoami({ authorization: `Bearer ${reg.json.token}` })).json.playerId).toBe(reg.json.playerId);

    const login = await post('/v1/auth/password/login', { username: ` ${u} `, password: 'matkhau123' });
    expect(login.status).toBe(200);
    expect(login.json.playerId).toBe(reg.json.playerId);
    expect(login.json.token).not.toBe(reg.json.token);
    expect(login.json.switched).toBe(true);
    // Đăng nhập khi đang chơi đúng tài khoản đó: dùng lại phiên, không đổi người.
    const again = await post('/v1/auth/password/login', { username: u, password: 'matkhau123' }, login.json.token);
    expect(again.json.token).toBe(login.json.token);
    expect(again.json.switched).toBe(false);
  });

  it('sai mật khẩu và tên không có đều 401 bad_credentials', async () => {
    const u = uname();
    await post('/v1/auth/password/register', { username: u, password: 'dungroi1' });
    const wrong = await post('/v1/auth/password/login', { username: u, password: 'sairoi12' });
    expect(wrong.status).toBe(401);
    expect(wrong.json.code).toBe('bad_credentials');
    const none = await post('/v1/auth/password/login', { username: uname(), password: 'dungroi1' });
    expect(none.status).toBe(401);
    expect(none.json.code).toBe('bad_credentials');
  });

  it('tên trùng 409, tên hay mật khẩu sai luật 400', async () => {
    const u = uname();
    expect((await post('/v1/auth/password/register', { username: u, password: 'abcdef' })).status).toBe(200);
    const dup = await post('/v1/auth/password/register', { username: u, password: 'abcdef' });
    expect(dup.status).toBe(409);
    expect(dup.json.code).toBe('username_taken');
    expect((await post('/v1/auth/password/register', { username: 'a b', password: 'abcdef' })).json.code).toBe('bad_username');
    expect((await post('/v1/auth/password/register', { username: '1abc', password: 'abcdef' })).json.code).toBe('bad_username');
    expect((await post('/v1/auth/password/register', { username: uname(), password: '123' })).json.code).toBe('bad_password');
    expect((await post('/v1/auth/password/register', { username: 5 })).json.code).toBe('bad_request');
  });

  it('khách đăng ký thì gắn tên vào chính tài khoản khách (giữ playerId, giữ token)', async () => {
    const dev = await createDeviceKey();
    const g = await post('/v1/auth/guest', await guestBody(dev));
    const u = uname();
    const reg = await post('/v1/auth/password/register', { username: u, password: 'matkhau1' }, g.json.token);
    expect(reg.status).toBe(200);
    expect(reg.json.switched).toBe(false);
    expect(reg.json.playerId).toBe(g.json.playerId);
    expect(reg.json.token).toBe(g.json.token);
    const d1 = await db();
    const row = await d1.prepare('select "isGuest" from "user" where "id" = ?').bind(g.json.playerId).first<{ isGuest: number }>();
    expect(Number(row?.isGuest)).toBe(0);
    // Đã có tên: đăng ký tiếp là tạo tài khoản mới.
    const second = await post('/v1/auth/password/register', { username: uname(), password: 'matkhau1' }, g.json.token);
    expect(second.json.switched).toBe(true);
    expect(second.json.playerId).not.toBe(g.json.playerId);
    // Đăng nhập bằng tên từ máy khác trả đúng người chơi khách ban đầu.
    const login = await post('/v1/auth/password/login', { username: u, password: 'matkhau1' });
    expect(login.json.playerId).toBe(g.json.playerId);
  });
});
