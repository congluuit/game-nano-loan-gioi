// Xóa tài khoản trong workerd thật qua createTestHarness: D1 cục bộ (0002_auth, 0006_account),
// đăng nhập khách thật, PlayerActor thật. Cron chạy với now giả qua /test/cron của account-worker.ts.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAllMigrations } from './d1-migrate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { ACCOUNT_DELETE_CONFIRM } from '@nxt/core';
import type { AccountResponse, PlayerState } from '@nxt/core';
import { onlineAccount } from '@nxt/data';
import type { Env } from '../src/env';
import { createDeviceKey, signGuest } from '../src/auth/device';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DAY = 86_400_000;
let server: TestHarness;

async function db(): Promise<D1Database> {
  return (await server.getWorker<Env>().getEnv()).DB;
}

/** Áp mọi migration (cần roles, user_legal, cột server_id). */
async function migrate(): Promise<void> {
  const d1 = await db();
  await applyAllMigrations(d1, ROOT);
}

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: 'nxt-account-test',
        main: './test/account-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', AUTH_SECRET: 'nxt-account-test-secret-0123456789abcdef', ALLOWED_ORIGINS: '' },
        d1_databases: [{ binding: 'DB', database_name: 'nxt-account-test', database_id: 'nxt-account-test' }],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'PROBE', class_name: 'WipeProbe' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'WipeProbe'] }]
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

/** Tạo người chơi khách thật, trả token và playerId. */
async function guest(): Promise<{ token: string; playerId: string; dev: Awaited<ReturnType<typeof createDeviceKey>> }> {
  const dev = await createDeviceKey();
  const ts = Date.now();
  const r = await req('POST', '/v1/auth/guest', undefined, { deviceId: dev.deviceId, publicKey: dev.publicKey, ts, sig: await signGuest(dev.keyPair.privateKey, dev.deviceId, ts) });
  expect(r.status).toBe(200);
  return { token: r.json.token, playerId: r.json.playerId, dev };
}

async function count(table: string, col: string, id: string): Promise<number> {
  const row = await (await db()).prepare(`select count(*) as n from "${table}" where "${col}" = ?`).bind(id).first<{ n: number }>();
  return row?.n ?? 0;
}

async function cron(now: number, guild = false) {
  return (await req('POST', `/test/cron?now=${now}${guild ? '&guild=1' : ''}`)).json as { due: number; deleted: number; cancelled: number; failed: number };
}

async function playerTables(name: string): Promise<string[]> {
  const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name });
  const rows = (await sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'")) as { name: string }[];
  return rows.map(r => r.name);
}

describe('GET /v1/account', () => {
  it('khách mới: chưa gắn provider, có ngày tạo, chưa hẹn xóa, chưa chuyển save', async () => {
    const g = await guest();
    const r = await req('GET', '/v1/account', g.token);
    expect(r.status).toBe(200);
    const a = r.json as AccountResponse;
    expect(a.playerId).toBe(g.playerId);
    expect(a.isGuest).toBe(true);
    expect(a.providers).toEqual([]);
    expect(a.createdAt).toBeGreaterThan(Date.now() - 60_000);
    expect(a.deleteAt).toBeNull();
    expect(a.imported).toBe(false);
  });

  it('đọc provider đã gắn từ bảng account của better-auth', async () => {
    const g = await guest();
    const iso = new Date().toISOString();
    await (await db()).prepare('insert into "account" ("id","accountId","providerId","userId","createdAt","updatedAt") values (?,?,?,?,?,?)')
      .bind(`acc-${g.playerId}`, 'google-sub-1', 'google', g.playerId, iso, iso).run();
    const a = (await req('GET', '/v1/account', g.token)).json as AccountResponse;
    expect(a.isGuest).toBe(false);
    expect(a.providers.map(p => p.provider)).toEqual(['google']);
    expect(a.providers[0]!.linkedAt).toBe(Date.parse(iso));
  });

  it('chưa đăng nhập thì 401', async () => {
    expect((await req('GET', '/v1/account')).status).toBe(401);
  });
});

describe('hẹn xóa và hủy', () => {
  it('xác nhận sai hay thiếu thì 400 và không hẹn', async () => {
    const g = await guest();
    for (const body of [undefined, {}, { confirm: true }, { confirm: 'DELETE' }, { confirm: 'xoa' }]) {
      const r = await req('POST', '/v1/account/delete', g.token, body);
      expect(r.status).toBe(400);
      expect(r.json.code).toBe('confirm');
    }
    expect(await count('account_deletions', 'userId', g.playerId)).toBe(0);
  });

  it('hẹn sau deleteDays ngày, gửi lại giữ hạn cũ, đăng nhập lại vẫn được và thấy hạn, hủy thì hết hạn', async () => {
    const g = await guest();
    const t0 = Date.now();
    const r = await req('POST', '/v1/account/delete', g.token, { confirm: ACCOUNT_DELETE_CONFIRM });
    expect(r.status).toBe(200);
    const deleteAt = (r.json as AccountResponse).deleteAt!;
    expect(deleteAt).toBeGreaterThanOrEqual(t0 + onlineAccount.deleteDays * DAY);
    expect(deleteAt).toBeLessThanOrEqual(Date.now() + onlineAccount.deleteDays * DAY);

    const again = await req('POST', '/v1/account/delete', g.token, { confirm: ACCOUNT_DELETE_CONFIRM });
    expect(again.json.deleteAt).toBe(deleteAt);

    // Đăng nhập lại bằng cùng thiết bị: cùng playerId, thấy hạn để hủy.
    const ts = Date.now();
    const re = await req('POST', '/v1/auth/guest', undefined, { deviceId: g.dev.deviceId, publicKey: g.dev.publicKey, ts, sig: await signGuest(g.dev.keyPair.privateKey, g.dev.deviceId, ts) });
    expect(re.status).toBe(200);
    expect(re.json.playerId).toBe(g.playerId);
    expect((await req('GET', '/v1/account', re.json.token)).json.deleteAt).toBe(deleteAt);

    const c = await req('POST', '/v1/account/delete/cancel', re.json.token);
    expect(c.status).toBe(200);
    expect(c.json.deleteAt).toBeNull();
    expect(await count('account_deletions', 'userId', g.playerId)).toBe(0);
    // Hủy khi chưa hẹn vẫn trả thông tin bình thường.
    expect((await req('POST', '/v1/account/delete/cancel', re.json.token)).status).toBe(200);
  });
});

describe('cron xóa tài khoản', () => {
  it('chưa tới hạn không xóa; tới hạn xóa D1 và làm DO trống; người đã hủy không bị xóa; nhật ký không có định danh', async () => {
    const del = await guest();
    const keep = await guest();
    // Có state trên server cho cả hai (getState qua GET /v1/account đã tạo), thêm một lệnh cho chắc có player_cmds.
    for (const g of [del, keep]) {
      await req('GET', '/v1/account', g.token);
      const r = await req('POST', `/test/cmd?name=${g.playerId}`, undefined, { cmdId: 'c1', cmd: { kind: 'claim_idle' }, baseHash: '' });
      expect(r.status).toBe(200);
    }
    const a = (await req('POST', '/v1/account/delete', del.token, { confirm: ACCOUNT_DELETE_CONFIRM })).json as AccountResponse;
    const b = (await req('POST', '/v1/account/delete', keep.token, { confirm: ACCOUNT_DELETE_CONFIRM })).json as AccountResponse;
    await req('POST', '/v1/account/delete/cancel', keep.token);
    const deleteAt = a.deleteAt!;
    expect(b.deleteAt).not.toBeNull();

    // Một ngày trước hạn: không ai bị xóa.
    const early = await cron(deleteAt - DAY);
    expect(early.deleted).toBe(0);
    expect(await count('user', 'id', del.playerId)).toBe(1);
    expect(await playerTables(del.playerId)).toContain('player_state');

    const logBefore = (await (await db()).prepare('select count(*) as n from "account_deletion_log"').first<{ n: number }>())!.n;
    const rep = await cron(deleteAt + 1000);
    expect(rep.failed).toBe(0);
    expect(rep.deleted).toBeGreaterThanOrEqual(1);

    for (const [t, col] of [['user', 'id'], ['session', 'userId'], ['account', 'userId'], ['guest_device', 'userId'], ['account_deletions', 'userId']] as const) {
      expect(await count(t, col, del.playerId), t).toBe(0);
    }
    expect(await playerTables(del.playerId)).toEqual([]);
    // Phiên cũ hết dùng được (bộ nhớ đệm phiên của isolate giữ tối đa 60 giây, nên dùng token chưa từng vào đệm: đăng nhập lại).
    const ts = Date.now();
    const re = await req('POST', '/v1/auth/guest', undefined, { deviceId: del.dev.deviceId, publicKey: del.dev.publicKey, ts, sig: await signGuest(del.dev.keyPair.privateKey, del.dev.deviceId, ts) });
    expect(re.status).toBe(200);
    expect(re.json.playerId).not.toBe(del.playerId);

    // Người đã hủy còn nguyên.
    expect(await count('user', 'id', keep.playerId)).toBe(1);
    expect(await count('guest_device', 'userId', keep.playerId)).toBe(1);
    expect(await playerTables(keep.playerId)).toContain('player_state');

    const d1 = await db();
    expect((await d1.prepare('select count(*) as n from "account_deletion_log"').first<{ n: number }>())!.n).toBe(logBefore + rep.deleted);
    const log = await d1.prepare('select * from "account_deletion_log" order by "id" desc limit 1').first<Record<string, unknown>>();
    expect(Object.keys(log!).sort()).toEqual(['deletedAt', 'id', 'providers', 'requestedAt', 'wasGuest']);
    expect(log!.wasGuest).toBe(1);
    expect(JSON.stringify(log)).not.toContain(del.playerId);

    // Chạy lại sau khi xong: không còn gì tới hạn của người đã xóa.
    expect((await cron(deleteAt + 2000)).deleted).toBe(0);
  });

  it('người đang ở bang: gọi leaveGuild với đúng bang trước khi xóa', async () => {
    const g = await guest();
    await req('GET', '/v1/account', g.token);
    const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name: g.playerId });
    const rows = (await sql.exec('SELECT json FROM player_state WHERE id = 1')) as { json: string }[];
    const state = JSON.parse(rows[0]!.json) as PlayerState;
    state.guild = { ...state.guild, id: 'bang-test-1' };
    await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify(state));
    await server.getWorker().evictDurableObject('PLAYER', { name: g.playerId });

    const a = (await req('POST', '/v1/account/delete', g.token, { confirm: ACCOUNT_DELETE_CONFIRM })).json as AccountResponse;
    const rep = await cron(a.deleteAt! + 1000, true);
    expect(rep.failed).toBe(0);
    const left = (await req('GET', '/test/left')).json as { playerId: string; guildId: string }[];
    expect(left).toContainEqual({ playerId: g.playerId, guildId: 'bang-test-1' });
    expect(await count('user', 'id', g.playerId)).toBe(0);
  });
});

describe('wipePlayer', () => {
  it('xóa mọi bảng SQLite, khóa KV và alarm', async () => {
    const r = (await req('POST', '/test/wipe-probe?name=p1')).json as { before: string[]; tables: string[]; alarm: number | null; keys: number };
    expect(r.before).toEqual(expect.arrayContaining(['a', 'b']));
    expect(r.tables).toEqual([]);
    expect(r.alarm).toBeNull();
    expect(r.keys).toBe(0);
  });
});
