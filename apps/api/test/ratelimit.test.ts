// Giới hạn tần suất với binding giả: dưới trần cho qua, vượt trần 429 kèm Retry-After, thiếu binding cho qua,
// khóa theo tài khoản (cmd, read) hay IP (auth, route đọc công khai), lớp chặn dồn dập 1 giây của /v1/cmd, giới hạn chuyển save.
import { beforeEach, describe, expect, it } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { onlineRateLimit } from '@nxt/data';
import type { AppEnv } from '../src/env';
import {
  burstExceeded, IMPORT_PER_MINUTE, importExceeded, rateLimitAuth, rateLimitCmd, rateLimitImport, rateLimitRead, resetBurstForTest,
  resetImportForTest
} from '../src/middleware/ratelimit';
import { passwordRoutes } from '../src/auth/password';

const fakeLimit = (cap: number) => {
  const counts = new Map<string, number>();
  const keys: string[] = [];
  return {
    keys,
    limit: async ({ key }: { key: string }) => {
      keys.push(key);
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return { success: n <= cap };
    }
  };
};

const makeApp = () => {
  const app = new Hono<AppEnv>();
  app.use('/p/*', async (c, next) => {
    c.set('playerId', c.req.header('x-player') ?? 'p1');
    await next();
  });
  app.use('/p/cmd', rateLimitCmd);
  app.use('/p/read', rateLimitRead);
  app.use('/p/import', rateLimitImport);
  app.use('/auth', rateLimitAuth);
  // Route công khai không qua phiên (như /v1/servers): không có playerId.
  app.use('/servers', rateLimitRead);
  app.all('*', c => c.json({ ok: true }));
  return app;
};

const hit = (app: Hono<AppEnv>, path: string, env: object, headers: Record<string, string> = {}) =>
  app.request(path, { method: 'POST', headers }, env);

beforeEach(() => {
  resetBurstForTest();
  resetImportForTest();
});

describe('ratelimit', () => {
  it('auth: dưới trần cho qua, vượt trần 429, khóa theo IP', async () => {
    const app = makeApp();
    const RL_AUTH = fakeLimit(2);
    const ip = { 'CF-Connecting-IP': '1.2.3.4' };
    expect((await hit(app, '/auth', { RL_AUTH }, ip)).status).toBe(200);
    expect((await hit(app, '/auth', { RL_AUTH }, ip)).status).toBe(200);
    const r = await hit(app, '/auth', { RL_AUTH }, ip);
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe(String(onlineRateLimit.retryAfterSec));
    expect(((await r.json()) as { error: string }).error).toBeTruthy();
    expect((await hit(app, '/auth', { RL_AUTH }, { 'CF-Connecting-IP': '5.6.7.8' })).status).toBe(200);
    expect(RL_AUTH.keys[0]).toBe('auth:1.2.3.4');
  });

  it('cmd và read khóa theo tài khoản', async () => {
    const app = makeApp();
    const RL_CMD = fakeLimit(1);
    const RL_READ = fakeLimit(1);
    const env = { RL_CMD, RL_READ };
    expect((await hit(app, '/p/cmd', env, { 'x-player': 'a' })).status).toBe(200);
    expect((await hit(app, '/p/cmd', env, { 'x-player': 'a' })).status).toBe(429);
    expect((await hit(app, '/p/cmd', env, { 'x-player': 'b' })).status).toBe(200);
    expect((await hit(app, '/p/read', env, { 'x-player': 'a' })).status).toBe(200);
    expect((await hit(app, '/p/read', env, { 'x-player': 'a' })).status).toBe(429);
    expect(RL_CMD.keys).toEqual(['cmd:a', 'cmd:a', 'cmd:b']);
    expect(RL_READ.keys[0]).toBe('read:a');
  });

  it('route đọc công khai (không phiên) khóa theo IP, không dùng chung một xô', async () => {
    const app = makeApp();
    const RL_READ = fakeLimit(1);
    expect((await hit(app, '/servers', { RL_READ }, { 'CF-Connecting-IP': '1.1.1.1' })).status).toBe(200);
    expect((await hit(app, '/servers', { RL_READ }, { 'CF-Connecting-IP': '2.2.2.2' })).status).toBe(200);
    expect((await hit(app, '/servers', { RL_READ }, { 'CF-Connecting-IP': '1.1.1.1' })).status).toBe(429);
    expect(RL_READ.keys).toEqual(['read:ip:1.1.1.1', 'read:ip:2.2.2.2', 'read:ip:1.1.1.1']);
    expect(RL_READ.keys.some(k => k.includes('undefined'))).toBe(false);
  });

  it('chuyển save: binding RL_AUTH với khóa import theo tài khoản, lớp trong isolate chặn quá IMPORT_PER_MINUTE lần mỗi phút', async () => {
    const app = makeApp();
    const RL_AUTH = fakeLimit(100);
    const env = { RL_AUTH };
    for (let i = 0; i < IMPORT_PER_MINUTE; i++) expect((await hit(app, '/p/import', env, { 'x-player': 'a' })).status).toBe(200);
    const r = await hit(app, '/p/import', env, { 'x-player': 'a' });
    expect(r.status).toBe(429);
    expect(r.headers.get('Retry-After')).toBe(String(onlineRateLimit.retryAfterSec));
    expect((await hit(app, '/p/import', env, { 'x-player': 'b' })).status).toBe(200);
    expect(RL_AUTH.keys).toEqual([...Array(IMPORT_PER_MINUTE).fill('import:a'), 'import:b']);
    // Binding vượt trần cũng 429.
    resetImportForTest();
    const strict = fakeLimit(1);
    expect((await hit(app, '/p/import', { RL_AUTH: strict }, { 'x-player': 'c' })).status).toBe(200);
    expect((await hit(app, '/p/import', { RL_AUTH: strict }, { 'x-player': 'c' })).status).toBe(429);
  });

  it('lớp đếm chuyển save sang phút mới thì đếm lại', () => {
    for (let i = 0; i < IMPORT_PER_MINUTE; i++) expect(importExceeded('x', 60_000)).toBe(false);
    expect(importExceeded('x', 119_999)).toBe(true);
    expect(importExceeded('y', 119_999)).toBe(false);
    expect(importExceeded('x', 120_000)).toBe(false);
  });

  it('thiếu binding thì cho qua', async () => {
    const app = makeApp();
    for (let i = 0; i < 20; i++) expect((await hit(app, '/auth', {})).status).toBe(200);
    expect((await hit(app, '/p/read', {})).status).toBe(200);
  });

  it('lớp chặn dồn dập: quá cmdBurstPerSecond lệnh trong 1 giây', () => {
    const cap = onlineRateLimit.cmdBurstPerSecond;
    for (let i = 0; i < cap; i++) expect(burstExceeded('x', 5_000)).toBe(false);
    expect(burstExceeded('x', 5_999)).toBe(true);
    expect(burstExceeded('y', 5_999)).toBe(false);
    expect(burstExceeded('x', 6_000)).toBe(false);
  });

  it('trần trong online/ratelimit.json khớp wrangler.toml', async () => {
    const { readFile } = await import('node:fs/promises');
    const toml = await readFile(join(dirname(fileURLToPath(import.meta.url)), '..', 'wrangler.toml'), 'utf8');
    const want: Record<string, number> = {
      RL_CMD: onlineRateLimit.cmdPerMinute,
      RL_AUTH: onlineRateLimit.authPerMinute,
      RL_READ: onlineRateLimit.readPerMinute
    };
    const re = /name = "(RL_\w+)"\s+namespace_id = "\d+"\s+simple = \{ limit = (\d+), period = (\d+) \}/g;
    let n = 0;
    for (const m of toml.matchAll(re)) {
      expect(Number(m[2])).toBe(want[m[1]!]);
      expect(Number(m[3])).toBe(onlineRateLimit.retryAfterSec);
      n++;
    }
    // Ba khối mỗi môi trường: dev, staging, production.
    expect(n).toBe(9);
  });
});

describe('đăng nhập mật khẩu: thêm xô theo tên tài khoản', () => {
  it('nhiều IP dò một tài khoản vẫn bị chặn theo tên (khóa login:<tên chữ thường>), tên khác không ảnh hưởng', async () => {
    const app = new Hono<AppEnv>();
    app.route('/v1/auth', passwordRoutes);
    const rl = fakeLimit(2);
    const db = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
    const env = { RL_AUTH: rl, DB: db, ENV_NAME: 'dev' };
    const login = (username: string, ip: string) => app.request('/v1/auth/password/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }, body: JSON.stringify({ username, password: 'sairoi12' })
    }, env);
    expect((await login('NguoiChoi1', '1.1.1.1')).status).toBe(401);
    expect((await login('nguoichoi1', '2.2.2.2')).status).toBe(401);
    const third = await login('nguoichoi1', '3.3.3.3');
    expect(third.status).toBe(429);
    expect(third.headers.get('Retry-After')).toBe(String(onlineRateLimit.retryAfterSec));
    expect(rl.keys.every(k => k === 'login:nguoichoi1')).toBe(true);
    expect((await login('nguoichoi2', '3.3.3.3')).status).toBe(401);
  });
});
