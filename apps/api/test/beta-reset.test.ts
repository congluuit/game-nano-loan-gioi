// Thu lại Beta theo máy chủ (route ở routes/admin-beta.ts, runner kind beta_reset ở servers/ops/wipe.ts và
// beta-reset.ts) trong workerd thật qua createTestHarness, D1 đủ migration, KV, mọi DO thật, waitMs 0.
// Dựng B1 (cụm b1, quà máy chủ khi tạo nhân vật, Beta nhờ cờ chung), K1 (cụm k1, máy chủ khác đang mở có quà riêng), D1 (thử xóa cả
// log), R1 và R2 (R2 đã gộp vào R1, cụm r1 dùng chung):
//   - Xem trước đếm đúng nhân vật thật, người ảo, tài khoản, bang, quà Beta, biên lai; danh sách máy chủ ghi Beta nhờ cờ chung.
//   - 400 confirm sai, dropLogs sai kiểu; 404 không có máy chủ; 409 máy chủ đã gộp đi, cụm còn máy chủ gộp vào.
//   - Chạy thật B1: job done, Dò rác sạch; nhân vật, bang, DO cụm, biên lai, quà Beta, khóa nhắc nhân vật mất; máy chủ closed,
//     Gợi ý 0, không còn nhân vật; tài khoản, phiên, nhân vật K1 và dữ liệu cụm k1 giữ; log admin, mã quà của B1 giữ; cờ Beta riêng tắt
//     (giữ cờ khác); audit beta_reset_start, beta_reset theo máy chủ.
//   - Sau đó tài khoản vẫn vào được, tạo nhân vật ở K1 nhận đúng quà K1, không tạo được ở B1 đã đóng.
//   - D1 với dropLogs: log admin, mã quà, thư hàng loạt của D1 về 0, audit thành dòng hệ thống, Dò rác vẫn sạch.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { AdminBetaServersResponse, BetaResetPreview, CreateRoleResponse, RolesResponse, ServerOpJob, StateResponse } from '@nxt/core';
import { guildData } from '@nxt/data';
import { hasObjectData } from '../src/servers/ops/leftovers';

let server: TestHarness;

interface Http { status: number; body: any }

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Http> {
  const res = await server.fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  const text = await res.text();
  let parsed: unknown = text;
  try { parsed = JSON.parse(text); } catch { /* giữ chữ */ }
  return { status: res.status, body: parsed };
}

const sql = async (q: string, params: unknown[] = []) => (await call('POST', '/test/sql', { sql: q, params })).body.results as any[];
const count = async (q: string, params: unknown[] = []) => Number((await sql(q, params))[0]?.n ?? 0);
const who = (user: string, role?: string): Record<string, string> => ({ 'X-Dev-Player': user, ...(role ? { 'X-Role': role } : {}) });
const touch = (ns: string, name: string, playerId = 'p_test') =>
  call('POST', `/test/touch?ns=${ns}&name=${encodeURIComponent(name)}`, { playerId });
const probe = async (ns: string, name: string) => (await call('GET', `/test/probe?ns=${ns}&name=${encodeURIComponent(name)}`)).body;
const hasData = async (ns: string, name: string) => hasObjectData(await probe(ns, name));
const kv = async (put: Record<string, string> = {}, get?: string) => (await call('POST', '/test/kv', { put, ...(get ? { get } : {}) })).body as { keys: string[]; value: string | null };
const dev = (id: string, cmd: unknown) => call('POST', `/test/dev?id=${encodeURIComponent(id)}`, { cmd });
const state = async (user: string, role: string) => {
  const r = await call('GET', '/v1/state', undefined, who(user, role));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return (r.body as StateResponse).state;
};

const WELCOME_ITEM = 'phu_thuong';
const WELCOME_QTY = 7;

async function addServer(id: string, world: string, perks: string, status = 'open', mergedInto = '', recommended = 0): Promise<void> {
  await sql(
    `INSERT OR REPLACE INTO servers (id, name, world_id, status, capacity, role_count, open_at, recommended, perks_json, merged_into, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, 5000, 0, 0, ?7, ?5, ?6, ?8, ?8)`,
    [id, id.toUpperCase(), world, status, perks, mergedInto, recommended, Date.now()]
  );
}

async function addUser(id: string): Promise<void> {
  const at = new Date().toISOString();
  await sql('INSERT OR IGNORE INTO "user" (id, name, email, emailVerified, createdAt, updatedAt, isGuest) VALUES (?1, ?1, ?2, 0, ?3, ?3, 1)', [id, `${id}@t.test`, at]);
  await sql('INSERT OR IGNORE INTO "session" (id, expiresAt, token, createdAt, updatedAt, userId) VALUES (?1, ?2, ?3, ?2, ?2, ?4)', [`s_${id}`, at, `tok_${id}`, id]);
}

async function newRole(user: string, serverId: string): Promise<string> {
  const r = await call('POST', '/v1/roles', { serverId }, who(user));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return (r.body as CreateRoleResponse).role.roleId;
}

async function createGuild(leader: string, world: string, name: string): Promise<string> {
  expect((await dev(leader, { kind: 'dev_set_cleared', stage: Math.max(guildData.createMinStage, 40) })).status).toBe(200);
  expect((await dev(leader, { kind: 'dev_grant', reward: [{ item: 'kimcuong', qty: 2000 }, { item: 'vang', qty: 200_000 }] })).status).toBe(200);
  const r = await call('POST', '/route/guild/create', { name, badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 },
    { 'X-Player': leader, 'X-World': world });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.guild.id as string;
}

async function runJob(path: string, body: unknown): Promise<ServerOpJob> {
  const r = await call('POST', path, body);
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  const id = (r.body as ServerOpJob).id;
  const end = Date.now() + 120_000;
  for (;;) {
    const j = (await call('GET', `/v1/admin/server-ops/${id}`)).body as ServerOpJob;
    if (j.state !== 'running' && j.state !== 'waiting') return j;
    if (Date.now() > end) throw new Error(`quá giờ chờ việc ${id}: ${j.phase} ${j.done}/${j.total}`);
    await new Promise(res => setTimeout(res, 150));
  }
}

const PERKS_B1 = JSON.stringify({ welcome: [{ item: WELCOME_ITEM, qty: WELCOME_QTY }] });
const K1_QTY = 5;
const PERKS_K1 = JSON.stringify({ welcome: [{ item: WELCOME_ITEM, qty: K1_QTY }] });
const VIRTUAL_B1 = 'v_b1virtual01';
let u1B1 = '';
let u2B1 = '';
let u1K1 = '';
let b1Guild = '';
let d1Role = '';

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-beta-reset-test',
        main: './test/beta-reset-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', TRUST_CLIENT_FLAGS: '1', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' }, { name: 'WORLD_CHAT', class_name: 'WorldChat' },
            { name: 'DIRECT_CHAT', class_name: 'DirectChat' }, { name: 'GUILD', class_name: 'GuildActor' },
            { name: 'GUILD_WAR_HUB', class_name: 'GuildWarHub' }, { name: 'GUILD_WAR', class_name: 'GuildWarActor' },
            { name: 'SUMMIT', class_name: 'SummitActor' }, { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'SERVER_OPS', class_name: 'ServerOpsActor' }, { name: 'GUILD_PARTY', class_name: 'GuildPartyActor' }
          ]
        },
        migrations: [{
          tag: 'v1',
          new_sqlite_classes: ['PlayerActor', 'SeasonLeaderboard', 'ArenaLadder', 'WorldChat', 'DirectChat', 'GuildActor', 'GuildWarHub',
            'GuildWarActor', 'SummitActor', 'WorldBoss', 'ServerOpsActor', 'GuildPartyActor']
        }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-beta-reset-test', database_id: 'nxt-beta-reset-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-beta-reset-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');

  await addServer('b1', 'b1', PERKS_B1, 'open', '', 1);
  await addServer('k1', 'k1', PERKS_K1);
  await addServer('d1', 'd1', '{}');
  await addServer('r1', 'r1', '{}');
  await addServer('r2', 'r1', '{}', 'merged', 'r1');
  for (const u of ['dev_u1', 'dev_u2', 'dev_u3']) await addUser(u);
  // Beta nhờ cờ chung; cờ riêng của B1 chỉ có số Kim Cương (phải giữ sau khi thu lại).
  await kv({ 'live:flags': JSON.stringify({ beta: true }), 'srv:b1:flags': JSON.stringify({ beta_gems: 777 }) });

  u1B1 = await newRole('u1', 'b1');
  u2B1 = await newRole('u2', 'b1');
  u1K1 = await newRole('u1', 'k1');
  d1Role = await newRole('u3', 'd1');
  // Người ảo của B1 (dòng roles ghi thẳng).
  await sql(`INSERT INTO roles (role_id, user_id, server_id, world_id, name, name_key, stage, power, tutorial_done, created_at, last_seen_at)
    VALUES (?1, ?1, 'b1', 'b1', 'Ảo Một', 'ảo một', 0, 0, 1, ?2, ?2)`, [VIRTUAL_B1, Date.now()]);

  // Nhân vật có state, nạp thử ở B1.
  expect((await state('u1', u1B1)).items[WELCOME_ITEM]).toBe(WELCOME_QTY);
  await state('u2', u2B1);
  await state('u1', u1K1);
  const buy = await call('POST', '/v1/beta/purchase', { product: 'kc_60' }, who('u1', u1B1));
  expect(buy.status, JSON.stringify(buy.body)).toBe(200);
  const now = Date.now();
  await sql("INSERT INTO beta_welcome (player_id, gems, at, server_id) VALUES (?1, 500, ?3, 'b1'), (?2, 500, ?3, 'b1')", [u1B1, u2B1, now]);
  await sql("INSERT INTO dorm_points (player_id, server_id, points, updated_at) VALUES (?1, 'b1', 100, ?3), (?2, 'k1', 90, ?3)", [u1B1, u1K1, now]);
  await sql(`INSERT INTO purchases (tx_id, player_id, product, source, amount_vnd, at, status, created_at, updated_at, server_id)
    VALUES ('web:that1', ?1, 'kc_60', 'web', 20000, ?2, 'granted', ?2, ?2, 'b1')`, [u1B1, now]);
  await sql("INSERT INTO admin_audit (at, actor, action, target, detail, server_id) VALUES (?1, 'qa', 'test_b1', 'b1', '', 'b1')", [now]);
  await sql("INSERT INTO giftcodes (code, reward, starts_at, expires_at, created_by, created_at, server_id) VALUES ('G_B1', '[]', 0, ?1, 'qa', ?1, 'b1')", [now + 86_400_000]);

  // Dữ liệu cụm b1, k1, r1.
  b1Guild = await createGuild(u1B1, 'b1', 'Hội Beta');
  for (const [w, p] of [['b1', u1B1], ['k1', u1K1]] as const) {
    await touch('BOARD', `${w}/tower:forever`, p);
    await touch('LADDER', `${w}/main`, p);
    await touch('WORLD_CHAT', `${w}/room:1`, p);
  }
  await touch('BOARD', 'd1/tower:forever', d1Role);
  // Log admin, mã quà, thư hàng loạt của D1 (thử dropLogs).
  await sql("INSERT INTO admin_audit (at, actor, action, target, detail, server_id) VALUES (?1, 'qa', 'test_d1', 'd1', '', 'd1')", [now]);
  await sql("INSERT INTO giftcodes (code, reward, starts_at, expires_at, created_by, created_at, server_id) VALUES ('G_D1', '[]', 0, ?1, 'qa', ?1, 'd1')", [now + 86_400_000]);
  await sql("INSERT INTO admin_mail_jobs (id, at, actor, mail, target, total, server_id) VALUES ('mj_d1', ?1, 'qa', '{}', 'all', 1, 'd1')", [now]);
  await kv({ [`note:${u1B1}:x`]: '1', 'cron:done:b1/wb:2026-11-01': '1', [`note:${u1K1}:x`]: '1' });
}, 180_000);

afterAll(async () => { await server?.close(); });

describe('xem trước và danh sách', () => {
  it('xem trước B1 đếm đúng, không đổi gì', async () => {
    const r = await call('GET', '/v1/admin/beta/b1/off');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const p = r.body as BetaResetPreview;
    expect(p).toMatchObject({
      serverId: 'b1', level: 'world', worldId: 'b1', enabled: true, source: 'global', roles: 2, virtual: 1, accounts: 2, guilds: 1,
      welcomed: 2, betaPurchases: 1, realPurchases: 1, blockers: [], ok: true
    });
    expect(await count("SELECT COUNT(*) AS n FROM roles WHERE server_id = 'b1'")).toBe(3);
    expect((await sql("SELECT status FROM servers WHERE id = 'b1'"))[0].status).toBe('open');
  });

  it('danh sách Beta theo máy chủ ghi nguồn bật và đồ Beta còn', async () => {
    const r = await call('GET', '/v1/admin/beta/servers');
    expect(r.status).toBe(200);
    const res = r.body as AdminBetaServersResponse;
    expect(res.global).toBe(true);
    const b1 = res.servers.find(s => s.id === 'b1')!;
    expect(b1).toMatchObject({ enabled: true, source: 'global', roles: 3, welcomed: 2, betaPurchases: 1, resetting: false });
    expect(res.servers.find(s => s.id === 'k1')).toMatchObject({ enabled: true, source: 'global' });
    expect(res.servers.find(s => s.id === 'alpha')).toMatchObject({ enabled: true, source: 'perks' });
  });

  it('400 confirm sai, 404 không có máy chủ, 409 máy chủ đã gộp đi hay cụm còn máy chủ gộp vào', async () => {
    expect((await call('POST', '/v1/admin/beta/b1/off', { confirm: 'b2', waitMs: 0 })).status).toBe(400);
    expect((await call('POST', '/v1/admin/beta/b1/off', {})).status).toBe(400);
    expect((await call('POST', '/v1/admin/beta/b1/off', { confirm: 'b1', dropLogs: 'có', waitMs: 0 })).status).toBe(400);
    expect((await call('POST', '/v1/admin/beta/zz9/off', { confirm: 'zz9' })).status).toBe(404);
    expect((await call('GET', '/v1/admin/beta/zz9/off')).status).toBe(404);
    const merged = await call('GET', '/v1/admin/beta/r2/off');
    expect(merged.body.ok).toBe(false);
    expect((await call('POST', '/v1/admin/beta/r2/off', { confirm: 'r2', waitMs: 0 })).status).toBe(409);
    const shared = await call('GET', '/v1/admin/beta/r1/off');
    expect(shared.body.ok).toBe(false);
    expect(String(shared.body.blockers)).toContain('r2');
    expect((await call('POST', '/v1/admin/beta/r1/off', { confirm: 'r1', waitMs: 0 })).status).toBe(409);
    // Không có việc nào được giao, B1 vẫn nguyên.
    expect(await count("SELECT COUNT(*) AS n FROM roles WHERE server_id = 'b1'")).toBe(3);
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'beta_reset_start'")).toBe(0);
  });
});

describe('thu lại B1', () => {
  it('xóa dữ liệu chơi, giữ tài khoản, máy chủ khác, log admin; máy chủ đóng hẳn, Beta tắt', async () => {
    const k1Roles = await count("SELECT COUNT(*) AS n FROM roles WHERE server_id = 'k1'");
    const job = await runJob('/v1/admin/beta/b1/off', { confirm: 'b1', waitMs: 0 });
    expect(job.kind).toBe('beta_reset');
    expect(job.errors).toEqual([]);
    expect(job.leftovers).toEqual([]);
    expect(job.state).toBe('done');
    expect(job.opts['level']).toBe('world');
    expect(job.opts['dropLogs']).toBe(false);
    expect(job.phaseLabel).toBe('Đóng máy chủ');
    expect(job.counts).toMatchObject({ roles: 3, rolesWiped: 3, d1Rows: 0, kvKeys: 0, objects: 0 });

    // Máy chủ: đóng, bỏ Gợi ý, không nhân vật, giữ cụm và đặc quyền.
    const srv = (await sql("SELECT status, recommended, role_count, world_id, perks_json FROM servers WHERE id = 'b1'"))[0];
    expect(srv).toEqual({ status: 'closed', recommended: 0, role_count: 0, world_id: 'b1', perks_json: PERKS_B1 });

    // Dữ liệu chơi mất.
    expect(await count("SELECT COUNT(*) AS n FROM roles WHERE server_id = 'b1'")).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM guilds WHERE id = ?1', [b1Guild])).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM beta_welcome WHERE server_id = 'b1'")).toBe(0);
    expect(await sql('SELECT player_id, points FROM dorm_points')).toEqual([{ player_id: u1K1, points: 90 }]);
    expect(await count("SELECT COUNT(*) AS n FROM purchases WHERE server_id = 'b1'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM world_objects WHERE world_id = 'b1'")).toBe(0);
    for (const [ns, name] of [['PLAYER', u1B1], ['PLAYER', u2B1], ['BOARD', 'b1/tower:forever'], ['LADDER', 'b1/main'],
      ['WORLD_CHAT', 'b1/room:1'], ['GUILD', `g:${b1Guild}`]] as const) {
      expect(await hasData(ns, name), `${ns} ${name}`).toBe(false);
    }

    // Giữ: tài khoản, phiên, máy chủ khác, log admin, mã quà (mặc định không xóa log).
    expect(await count("SELECT COUNT(*) AS n FROM \"user\" WHERE id IN ('dev_u1', 'dev_u2')")).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM \"session\" WHERE userId IN ('dev_u1', 'dev_u2')")).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM roles WHERE server_id = 'k1'")).toBe(k1Roles);
    for (const [ns, name] of [['PLAYER', u1K1], ['BOARD', 'k1/tower:forever'], ['LADDER', 'k1/main'], ['WORLD_CHAT', 'k1/room:1']] as const) {
      expect(await hasData(ns, name), `${ns} ${name}`).toBe(true);
    }
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'test_b1' AND server_id = 'b1'")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM giftcodes WHERE code = 'G_B1'")).toBe(1);

    // KV: cờ Beta riêng tắt, cờ khác giữ; dấu thu lại đã bỏ; khóa nhắc nhân vật B1, mốc cron cụm b1 mất; của K1 còn.
    const k = await kv({}, 'srv:b1:flags');
    expect(JSON.parse(k.value!)).toEqual({ beta_gems: 777, beta: false });
    expect(k.keys).not.toContain('srv:b1:reset');
    expect(k.keys).not.toContain(`note:${u1B1}:x`);
    expect(k.keys).not.toContain('cron:done:b1/wb:2026-11-01');
    expect(k.keys).toContain(`note:${u1K1}:x`);
    expect(k.keys).toContain('live:flags');

    // Audit theo máy chủ.
    const start = await sql("SELECT actor, target, server_id FROM admin_audit WHERE action = 'beta_reset_start' AND target = 'b1'");
    expect(start).toEqual([{ actor: 'qa@test', target: 'b1', server_id: 'b1' }]);
    const done = await sql("SELECT target, detail, server_id FROM admin_audit WHERE action = 'beta_reset' AND target = 'b1'");
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ target: 'b1', server_id: 'b1' });
    expect(JSON.parse(done[0].detail)).toMatchObject({ roles: 3, level: 'world', dropLogs: false });

    // Trang Beta: máy chủ đã đóng không còn trong danh sách.
    const list = (await call('GET', '/v1/admin/beta/servers')).body as AdminBetaServersResponse;
    expect(list.servers.find(s => s.id === 'b1')).toBeUndefined();
    expect(list.servers.find(s => s.id === 'k1')).toMatchObject({ enabled: true, source: 'global' });
  }, 180_000);

  it('vào lại: tài khoản còn, tạo nhân vật ở máy chủ khác đang mở nhận đúng quà máy chủ đó, máy chủ đã đóng thì không', async () => {
    await sql('SELECT 1'); // bỏ đệm sổ máy chủ của isolate test
    const r1 = await call('GET', '/v1/roles', undefined, who('u1'));
    expect(r1.status).toBe(200);
    expect((r1.body as RolesResponse).roles.map(r => r.serverId)).toEqual(['k1']);
    const r2 = await call('GET', '/v1/roles', undefined, who('u2'));
    expect(r2.status).toBe(200);
    expect((r2.body as RolesResponse).roles).toEqual([]);

    const closed = await call('POST', '/v1/roles', { serverId: 'b1' }, who('u2'));
    // Máy chủ closed ẩn như không có (servers/routes.ts): 404 server_unknown, không tạo dòng roles.
    expect(closed.status).toBe(404);
    expect(closed.body.code).toBe('server_unknown');
    expect(await count("SELECT COUNT(*) AS n FROM roles WHERE server_id = 'b1'")).toBe(0);

    const fresh = await newRole('u2', 'k1');
    expect(fresh).not.toBe(u2B1);
    const s = await state('u2', fresh);
    expect(s.items[WELCOME_ITEM]).toBe(K1_QTY);
    expect(await count('SELECT COUNT(*) AS n FROM beta_welcome WHERE player_id = ?1', [u2B1])).toBe(0);
  }, 60_000);
});

describe('thu lại kèm xóa log', () => {
  it('D1 với dropLogs: log admin, mã quà, thư hàng loạt của máy chủ về 0, audit thành dòng hệ thống, Dò rác sạch', async () => {
    const job = await runJob('/v1/admin/beta/d1/off', { confirm: 'd1', dropLogs: true, waitMs: 0 });
    expect(job.state).toBe('done');
    expect(job.errors).toEqual([]);
    expect(job.leftovers).toEqual([]);
    expect(job.opts['dropLogs']).toBe(true);
    expect((await sql("SELECT status, role_count FROM servers WHERE id = 'd1'"))[0]).toEqual({ status: 'closed', role_count: 0 });
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE server_id = 'd1'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM giftcodes WHERE server_id = 'd1'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM admin_mail_jobs WHERE server_id = 'd1'")).toBe(0);
    const sys = await sql("SELECT action, server_id FROM admin_audit WHERE target = 'd1' AND action IN ('beta_reset_start', 'beta_reset') ORDER BY id");
    expect(sys).toEqual([{ action: 'beta_reset_start', server_id: '' }, { action: 'beta_reset', server_id: '' }]);
    expect(await hasData('PLAYER', d1Role)).toBe(false);
    expect(await hasData('BOARD', 'd1/tower:forever')).toBe(false);
    expect(await count("SELECT COUNT(*) AS n FROM \"user\" WHERE id = 'dev_u3'")).toBe(1);
    // B1 (không chọn xóa log) vẫn giữ log của mình.
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'test_b1' AND server_id = 'b1'")).toBe(1);
  }, 120_000);
});
