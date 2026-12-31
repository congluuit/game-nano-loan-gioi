// Báo lỗi client: kiểm lô, chuẩn hóa stack và dấu vân tay (thuần, Node); route POST /v1/errors ở Node (cỡ, JSON hỏng,
// giới hạn IP); và đi trọn trên D1 thật qua workerd: gom nhóm, đếm người không trùng, trần mẫu, lọc, đổi trạng thái, mở lại nhóm
// đã sửa khi build mới gặp lại, cron dọn.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { onlineErrors } from '@nxt/data';
import type { AdminErrorDetail, AdminErrorGroup, AdminErrorList } from '@nxt/core';
import type { AppEnv } from '../src/env';
import { fingerprintOf, normalizeFrame, normalizeMessage, normalizeStack, parseErrorBody } from '../src/errors/report';
import { clientErrorRoutes } from '../src/routes/client-errors';

const NOW = 1_800_000_000_000;

const chromeStack = (host: string, hash: string, col: number) =>
  `TypeError: Cannot read properties of undefined (reading 'hp')\n    at applyDamage (${host}/assets/index-${hash}.js:1:${col})\n    at tick (${host}/assets/index-${hash}.js:1:${col + 77})\n    at https://x.y/assets/vendor-${hash}.js?v=3:2:10`;

describe('parseErrorBody', () => {
  it('nhận lỗi đúng khuôn, cắt cỡ, bỏ lỗi hỏng', () => {
    const r = parseErrorBody({
      anon: 'install_ABC123',
      errors: [
        { kind: 'error', message: 'x'.repeat(onlineErrors.maxMessage + 50), stack: 's'.repeat(onlineErrors.maxStack + 9), screen: 'home', build: 'abc123', platform: 'android', at: NOW - 1000, count: 3 },
        { kind: 'hack', message: 'a' },
        { kind: 'net', message: '   ' },
        { kind: 'react', message: 'ok', build: 'bad build!', platform: 'pc', at: NOW + 3 * 86_400_000, count: 99999 },
        null
      ]
    }, NOW);
    if (typeof r === 'string') throw new Error(r);
    expect(r.anon).toBe('install_ABC123');
    expect(r.dropped).toBe(3);
    expect(r.errors[0]!.message.length).toBe(onlineErrors.maxMessage);
    expect(r.errors[0]!.stack.length).toBe(onlineErrors.maxStack);
    expect(r.errors[0]).toMatchObject({ platform: 'android', build: 'abc123', at: NOW - 1000, count: 3 });
    expect(r.errors[1]).toMatchObject({ platform: 'web', build: '', at: NOW, count: 1000, stack: '', screen: '' });
  });
  it('sai khuôn cả lô trả câu lỗi', () => {
    expect(typeof parseErrorBody(null, NOW)).toBe('string');
    expect(typeof parseErrorBody({ errors: 'a' }, NOW)).toBe('string');
    expect(parseErrorBody({ errors: Array(onlineErrors.maxBatch + 1).fill({ kind: 'error', message: 'a' }) }, NOW)).toMatch(/Tối đa/);
  });
});

describe('dấu vân tay', () => {
  it('chuẩn hóa khung: bỏ origin, query, hash Vite, số cột', () => {
    expect(normalizeFrame('at applyDamage (https://game.example.com/assets/index-B3xk9_aZ.js:1:2345)')).toBe('at applyDamage (/assets/index.js:1)');
    expect(normalizeFrame('tick@capacitor://localhost/assets/vendor.4f2a9c1b.js:12:9')).toBe('tick@/assets/vendor.js:12');
    expect(normalizeFrame('at Foo (http://localhost:5190/src/app/LivingSplash.tsx?t=1700:40:3)')).toBe('at Foo (/src/app/LivingSplash.tsx:40)');
    expect(normalizeFrame('at x (/src/living-splashes.js:4:1)')).toBe('at x (/src/living-splashes.js:4)');
  });
  it('bỏ dòng message đầu, lấy tối đa stackFrames khung', () => {
    const frames = normalizeStack(chromeStack('https://a.b', 'Zz12_abc', 100));
    expect(frames[0]).toBe('at applyDamage (/assets/index.js:1)');
    expect(frames).toHaveLength(3);
    expect(normalizeStack(Array(20).fill('at f (/a.js:1:1)').join('\n'))).toHaveLength(onlineErrors.stackFrames);
  });
  it('message: số và id hex thành chữ giữ chỗ', () => {
    expect(normalizeMessage('HTTP 503 POST /v1/cmd  id deadbeef1234')).toBe('HTTP N POST /vN/cmd id H');
  });
  it('cùng lỗi khác build, khác origin, khác cột thì chung nhóm; khác message thì khác nhóm', async () => {
    const a = await fingerprintOf('error', 'Lỗi 12', chromeStack('https://a.b', 'Zz12_abc', 100));
    const b = await fingerprintOf('error', 'Lỗi 99', chromeStack('capacitor://localhost', 'Qq98-xyz', 900));
    const c = await fingerprintOf('error', 'Lỗi khác', chromeStack('https://a.b', 'Zz12_abc', 100));
    const d = await fingerprintOf('react', 'Lỗi 12', chromeStack('https://a.b', 'Zz12_abc', 100));
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
    expect(d).not.toBe(a);
  });
});

describe('POST /v1/errors (Node, không DB)', () => {
  const app = new Hono<AppEnv>().route('/v1', clientErrorRoutes);
  const post = (body: string, env: object) => app.request('/v1/errors', { method: 'POST', body, headers: { 'Content-Type': 'text/plain' } }, env);
  it('JSON hỏng 400, quá lô 400, quá cỡ 413, lô rỗng ok không chạm DB', async () => {
    expect((await post('{', {})).status).toBe(400);
    expect((await post(JSON.stringify({ errors: Array(onlineErrors.maxBatch + 1).fill({ kind: 'error', message: 'a' }) }), {})).status).toBe(400);
    expect((await post(JSON.stringify({ errors: [], pad: 'x'.repeat(onlineErrors.maxBody) }), {})).status).toBe(413);
    const r = await post(JSON.stringify({ errors: [{ kind: 'nope', message: 'a' }] }), {});
    expect(await r.json()).toEqual({ ok: true, accepted: 0, dropped: 1 });
  });
  it('giới hạn tần suất theo IP qua RL_READ', async () => {
    const keys: string[] = [];
    const env = { RL_READ: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: false }) } };
    const r = await app.request('/v1/errors', { method: 'POST', body: '{}', headers: { 'CF-Connecting-IP': '1.2.3.4' } }, env);
    expect(r.status).toBe(429);
    expect(keys).toEqual(['errors:1.2.3.4']);
  });
});

describe('đi trọn trên D1 (workerd)', () => {
  let server: TestHarness;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await server.fetch(path, { method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const send = (anon: string, errors: object[]) => call('POST', '/v1/errors', { anon, errors });
  const list = async (q = '') => (await call('GET', `/v1/admin/errors${q}`)).body as AdminErrorList;
  /** Ghi D1 chạy trong waitUntil sau khi trả lời: chờ tới khi điều kiện đúng. */
  async function until<T>(fn: () => Promise<T>, ok: (v: T) => boolean): Promise<T> {
    for (let i = 0; i < 50; i++) {
      const v = await fn();
      if (ok(v)) return v;
      await new Promise(r => setTimeout(r, 50));
    }
    return fn();
  }
  const err = (message: string, build: string, extra: object = {}) =>
    ({ kind: 'error', message, stack: chromeStack('https://a.b', build === 'b2' ? 'Bb22_xyz' : 'Aa11_xyz', 50), build, platform: 'web', at: Date.now(), screen: 'battle', ...extra });

  beforeAll(async () => {
    server = createTestHarness({
      root: dirname(dirname(fileURLToPath(import.meta.url))),
      workers: [{
        config: {
          name: 'client-error-test',
          main: './test/client-error-worker.ts',
          compatibility_date: '2026-10-01',
          compatibility_flags: ['nodejs_compat'],
          vars: { ENV_NAME: 'dev' },
          d1_databases: [{ binding: 'DB', database_name: 'client-error-test', database_id: 'client-error-test', migrations_dir: 'migrations' }]
        }
      }]
    });
    await server.listen();
    await server.getWorker().applyD1Migrations('DB');
  });
  afterAll(async () => {
    await server?.close();
  });

  it('gom nhóm, đếm lần và người không trùng, gộp nền tảng', async () => {
    const r = await send('playerAAAA1', [err('Lỗi 1', 'b1', { count: 4 }), err('Lỗi 2', 'b1'), err('Khác hẳn', 'b1')]);
    expect(r.body).toEqual({ ok: true, accepted: 3, dropped: 0 });
    await send('playerAAAA1', [err('Lỗi 3', 'b1')]);
    await send('playerBBBB2', [err('Lỗi 4', 'b1', { platform: 'android' })]);
    const l = await until(() => list('?status=all'), v => v.groups.length === 2 && v.groups[0]!.count === 7);
    const g = l.groups[0]!;
    expect(g).toMatchObject({ count: 7, players: 2, status: 'open', firstBuild: 'b1', lastBuild: 'b1', kind: 'error' });
    expect(g.platforms.sort()).toEqual(['android', 'web']);
    expect(l.groups[1]).toMatchObject({ count: 1, players: 1, message: 'Khác hẳn' });
    expect(l.byStatus).toEqual({ open: 2, ignored: 0, fixed: 0 });
  });

  it('chi tiết có mẫu mới trước và trần mẫu mỗi nhóm', async () => {
    const fp = (await list()).groups[0]!.fingerprint;
    // Mỗi lô chỉ thêm một mẫu cho mỗi nhóm (lô 10 lỗi trùng không đè hết mẫu cũ).
    for (let i = 0; i < onlineErrors.samplesPerGroup + 3; i++) await send('playerCCCC3', [err(`Lỗi ${100 + i}`, 'b1', { screen: `s${i}` })]);
    const d = await until(async () => (await call('GET', `/v1/admin/errors/${fp}`)).body as AdminErrorDetail, v => v.samples?.length === onlineErrors.samplesPerGroup);
    expect(d.samples).toHaveLength(onlineErrors.samplesPerGroup);
    expect(d.samples[0]!.id).toBeGreaterThan(d.samples[1]!.id);
    expect(d.samples[0]!.stack).toContain('applyDamage');
    expect((await call('GET', '/v1/admin/errors/0000000000000000')).status).toBe(404);
    expect((await call('GET', '/v1/admin/errors/zz')).status).toBe(400);
  });

  it('bỏ qua và đã sửa; build mới gặp lại thì mở lại, build cũ thì không', async () => {
    const [main, other] = (await list()).groups;
    const fixed = (await call('PUT', `/v1/admin/errors/${main!.fingerprint}`, { status: 'fixed' })).body as AdminErrorGroup;
    expect(fixed).toMatchObject({ status: 'fixed', fixedBuild: 'b1' });
    expect((await call('PUT', `/v1/admin/errors/${other!.fingerprint}`, { status: 'ignored' })).body.status).toBe('ignored');
    expect((await call('PUT', `/v1/admin/errors/${other!.fingerprint}`, { status: 'xoa' })).status).toBe(400);

    const before = (await list('?status=fixed')).groups[0]!.count;
    await send('playerAAAA1', [err('Lỗi 5', 'b1'), err('Khác hẳn', 'b2')]);
    const stillFixed = await until(() => list('?status=fixed'), v => v.groups[0]?.count === before + 1);
    expect(stillFixed.groups[0]!.status).toBe('fixed');
    expect((await list('?status=ignored')).groups[0]!.count).toBe(2);

    await send('playerDDDD4', [err('Lỗi 6', 'b2')]);
    const reopened = await until(() => list('?status=open'), v => v.groups.length === 1);
    expect(reopened.groups[0]).toMatchObject({ fingerprint: main!.fingerprint, status: 'open', lastBuild: 'b2' });
    expect(reopened.byStatus).toEqual({ open: 1, ignored: 1, fixed: 0 });
    const audit = await call('POST', '/test/sql', { sql: "SELECT action, target FROM admin_audit WHERE action = 'error_status'" });
    expect(audit.body.results).toHaveLength(2);
  });

  it('lọc theo số ngày và cron dọn nhóm cũ', async () => {
    const old = Date.now() - 40 * 86_400_000;
    await call('POST', '/test/sql', { sql: 'UPDATE client_error_groups SET last_seen = ?1 WHERE status = ?2', params: [old, 'ignored'] });
    expect((await list('?status=all&days=7')).groups).toHaveLength(1);
    expect((await list('?status=all&days=90')).groups).toHaveLength(2);
    const purged = await call('POST', `/test/purge?now=${Date.now()}`);
    expect(purged.body.n).toBeGreaterThan(0);
    expect((await list('?status=all&days=90')).groups).toHaveLength(1);
    const left = await call('POST', '/test/sql', { sql: 'SELECT count(*) AS n FROM client_error_players' });
    expect(left.body.results[0].n).toBe(4);
  });
});
