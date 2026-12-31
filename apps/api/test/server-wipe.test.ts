// Xóa sạch, Dò rác, Đóng máy chủ trong workerd thật qua createTestHarness, D1 đủ
// migration, KV, mọi DO thật, waitMs 0. Dựng Alpha (cụm rỗng), S1 (cụm s1), S3 đã gộp vào S1 (cụm s1, merged), S2 (cụm s2):
// nhân vật thật (X-Dev-Player qua /v1/state, /v1/roles), bang, điểm bảng xếp hạng, ghế bậc thang, chat thế giới, chat riêng, Boss,
// Giải Đỉnh Cao, hub Bang chiến, một DO cũ không có trong sổ world_objects, dòng D1 có server_id, world_id, khóa KV.
//   - Lỗi route: 400 confirm sai, 404 không có máy chủ, 409 cụm còn máy chủ gộp vào, 409 còn nhân vật khi Đóng.
//   - Xóa sạch Alpha: job done, Dò rác 0 dòng D1, 0 khóa KV, 0 DO; user, session còn nguyên; một dòng audit hệ thống server_wipe;
//     không còn log có server_id alpha; S1 không mất gì. Dò rác riêng sau đó ra 0.
//   - Xóa S3 (đã gộp): mức nhân vật, S1 giữ nguyên dữ liệu cụm, nhân vật S3 rời bang và bảng S1.
//   - Xóa S2 với deleteOrphanAccounts: tài khoản chỉ có nhân vật ở S2 bị xóa, tài khoản còn nhân vật ở S1 giữ.
//   - Đóng máy chủ rỗng; việc nền đang bận thì 409.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { dayKey } from '@nxt/core';
import type { CreateRoleResponse, ServerOpJob } from '@nxt/core';
import { economy, guildData, summitWeekOf } from '@nxt/data';
import { hasObjectData, kvReason } from '../src/servers/ops/leftovers';
import { gameDays, legacyNames } from '../src/servers/ops/legacy';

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
const hasData = (p: any) => hasObjectData(p);
const kvKeys = async (put: Record<string, string> = {}) => (await call('POST', '/test/kv', { put })).body.keys as string[];
const dev = (id: string, cmd: unknown) => call('POST', `/test/dev?id=${encodeURIComponent(id)}`, { cmd });

const DAY = 86_400_000;
const today = dayKey(Date.now(), economy.daily);
const yesterday = dayKey(Date.now() - DAY, economy.daily);
const week = summitWeekOf(Date.now());

async function addServer(id: string, world: string, status = 'open', mergedInto = ''): Promise<void> {
  await sql(
    `INSERT OR REPLACE INTO servers (id, name, world_id, status, capacity, role_count, open_at, recommended, perks_json, merged_into, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, 5000, 0, 0, 0, '{}', ?5, ?6, ?6)`,
    [id, id.toUpperCase(), world, status, mergedInto, Date.now()]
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

async function seedGuildLeader(id: string): Promise<void> {
  expect((await dev(id, { kind: 'dev_set_cleared', stage: Math.max(guildData.createMinStage, 40) })).status).toBe(200);
  expect((await dev(id, { kind: 'dev_grant', reward: [{ item: 'kimcuong', qty: 2000 }, { item: 'vang', qty: 200_000 }] })).status).toBe(200);
}

async function createGuild(leader: string, world: string, name: string): Promise<string> {
  await seedGuildLeader(leader);
  const r = await call('POST', '/route/guild/create', { name, badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 },
    { 'X-Player': leader, 'X-World': world });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.guild.id as string;
}

/** Giao việc qua route rồi chờ xong. */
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

/** Số dòng D1 có server_id hay world_id cho trước, theo bảng (bỏ servers). */
async function scopeRows(col: 'server_id' | 'world_id', v: string): Promise<Record<string, number>> {
  const tables = (await sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%'"))
    .map(r => r.name as string).filter(t => t !== 'servers');
  const out: Record<string, number> = {};
  for (const t of tables) {
    const cols = (await sql(`PRAGMA table_info("${t}")`)).map(r => r.name as string);
    if (!cols.includes(col)) continue;
    const n = await count(`SELECT COUNT(*) AS n FROM "${t}" WHERE ${col} = ?1`, [v]);
    if (n) out[t] = n;
  }
  return out;
}

// Id nhân vật.
const A = 'dev_a';
const B = 'dev_b';
let bS1 = '';
let bS2 = '';
let cS2 = '';
const S3_ROLE = 'r_s3member0000001';
let alphaGuild = '';
let s1Guild = '';

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-server-wipe-test',
        main: './test/server-wipe-worker.ts',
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
        d1_databases: [{ binding: 'DB', database_name: 'nxt-server-wipe-test', database_id: 'nxt-server-wipe-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-server-wipe-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');

  await addServer('s1', 's1');
  await addServer('s2', 's2');
  await addServer('s3', 's1', 'merged', 's1');
  for (const u of [A, B, 'dev_c', 'dev_d']) await addUser(u);

  // Alpha: hai nhân vật cũ (role_id = user.id), bang, chat riêng giữa hai người.
  expect((await call('GET', '/v1/state', undefined, who('a'))).status).toBe(200);
  expect((await call('GET', '/v1/state', undefined, who('b'))).status).toBe(200);
  alphaGuild = await createGuild(A, '', 'Hội Alpha');
  // S1, S2: nhân vật mới.
  bS1 = await newRole('b', 's1');
  bS2 = await newRole('b', 's2');
  cS2 = await newRole('c', 's2');
  s1Guild = await createGuild(bS1, 's1', 'Hội Sơn Nhất');
  // S3 đã gộp vào S1: nhân vật có sẵn (dòng roles ghi thẳng), vào bang S1.
  await sql(`INSERT INTO roles (role_id, user_id, server_id, world_id, name, name_key, stage, power, tutorial_done, created_at, last_seen_at)
    VALUES (?1, 'dev_d', 's3', 's1', 'Khách Ba', 'khách ba', 0, 0, 1, ?2, ?2)`, [S3_ROLE, Date.now()]);
  expect((await call('GET', '/v1/state', undefined, who('d', S3_ROLE))).status).toBe(200);
  await seedGuildLeader(S3_ROLE);
  const join = await call('POST', '/route/guild/join', { guildId: s1Guild }, { 'X-Player': S3_ROLE, 'X-World': 's1' });
  expect(join.status, JSON.stringify(join.body)).toBe(200);

  // DO thế giới mỗi cụm.
  for (const [w, p] of [['', A], ['s1/', bS1]] as const) {
    await touch('BOARD', `${w}tower:forever`, p);
    await touch('WORLD_BOSS', `${w}wb:${today}`, p);
    await touch('LADDER', `${w}main`, p);
    await touch('WORLD_CHAT', `${w}room:1`, p);
    await touch('GUILD_WAR_HUB', `${w}main`, p);
    await touch('SUMMIT', `${w}summit:${week}`, p);
  }
  await touch('BOARD', 's1/tower:forever', S3_ROLE);
  await touch('BOARD', 's2/tower:forever', cS2);
  // DO cũ của Alpha chưa vào sổ (dữ liệu cũ): Boss hôm qua.
  await touch('WORLD_BOSS', `wb:${yesterday}`, A);
  await sql('DELETE FROM world_objects WHERE name = ?1', [`wb:${yesterday}`]);
  await touch('GUILD_PARTY', `gp:${alphaGuild}`);
  expect(hasData(await probe('GUILD_PARTY', `gp:${alphaGuild}`))).toBe(true);
  // Chat riêng Alpha.
  const dm = A < B ? `dm:${A}~${B}` : `dm:${B}~${A}`;
  await touch('DIRECT_CHAT', dm);
  const now = Date.now();
  await sql("INSERT INTO dm_threads (player_id, other_id, last_at, server_id) VALUES (?1, ?2, ?3, 'alpha'), (?2, ?1, ?3, 'alpha')", [A, B, now]);

  // Dòng D1 có server_id, world_id.
  for (const [srv, world, p] of [['alpha', '', A], ['s1', 's1', bS1], ['s2', 's2', cS2]] as const) {
    await sql("INSERT INTO chat_mutes (player_id, until, at, server_id) VALUES (?1, ?2, ?2, ?3)", [p, now + DAY, srv]);
    await sql('INSERT INTO funnel_players (player_id, created_day, created_at, last_day, server_id) VALUES (?1, ?2, ?3, ?2, ?4)', [p, today, now, srv]);
    await sql("INSERT INTO giftcodes (code, reward, starts_at, expires_at, created_by, created_at, server_id) VALUES (?1, '[]', 0, ?2, 'qa', ?2, ?3)", [`G_${srv}`, now + DAY, srv]);
    await sql("INSERT INTO admin_audit (at, actor, action, target, detail, server_id) VALUES (?1, 'qa', 'test', ?2, '', ?2)", [now, srv]);
    await sql("INSERT INTO event_boss (world_id, event_id, run, hp_max, created_at, updated_at) VALUES (?1, 'ev', 'r1', 100, ?2, ?2)", [world, now]);
    await sql("INSERT INTO chat_reports (at, reporter_id, msg_id, channel, reason, json, world_id) VALUES (?1, ?2, '1.1', 'world', 'x', '{}', ?3)", [now, p, world]);
    await sql("INSERT INTO market_stalls (player_id, server_id, world_id, session, power, data, updated_at) VALUES (?1, ?2, ?3, '2026-12-25.1', 1, '{}', ?4)", [p, srv, world, now]);
    await sql('INSERT INTO dorm_points (player_id, server_id, points, updated_at) VALUES (?1, ?2, 100, ?3)', [p, srv, now]);
  }
  await sql("INSERT INTO giftcodes (code, reward, starts_at, expires_at, created_by, created_at, server_id) VALUES ('G_ALL', '[]', 0, ?1, 'qa', ?1, '')", [now + DAY]);
  await sql("INSERT INTO admin_audit (at, actor, action, target, detail) VALUES (?1, 'qa', 'test_all', '', '')", [now]);
  await sql("INSERT INTO player_bans (player_id, reason, at, banned_by) VALUES (?1, 'thử', ?2, 'qa')", [A, now]);

  // KV.
  await kvKeys({
    'srv:alpha:flags': '{}', 'cron:done:wb:2026-11-01': '1', [`note:${A}:x`]: '1',
    'srv:s1:flags': '{}', 'cron:done:s1/wb:2026-11-01': '1', [`note:${bS1}:x`]: '1', 'push:bc:boss_new:2026-11-01': '{}'
  });
}, 180_000);

afterAll(async () => { await server?.close(); });

describe('phần thuần', () => {
  it('tên DO cũ: mọi ngày từ legacyFrom, mọi phòng, hub, bậc thang, theo cụm', () => {
    const now = Date.parse('2026-10-03T12:00:00Z');
    expect(gameDays('2026-10-01', now)).toEqual(['2026-10-01', '2026-10-02', '2026-10-03']);
    expect(gameDays('sai', now)).toEqual(['2026-10-03']);
    const alpha = legacyNames('', '2026-10-01', now);
    expect(alpha).toContain('WORLD_BOSS|wb:2026-10-02');
    expect(alpha).toContain('LADDER|main');
    expect(alpha).toContain('GUILD_WAR_HUB|main');
    expect(alpha).toContain('WORLD_CHAT|room:1');
    expect(alpha.some(k => k.startsWith('SUMMIT|summit:'))).toBe(true);
    expect(alpha).toContain('BOARD|tower:forever');
    const s1 = legacyNames('s1', '2026-10-01', now);
    expect(s1).toContain('WORLD_BOSS|s1/wb:2026-10-02');
    expect(s1.every(k => k.includes('|s1/'))).toBe(true);
  });

  it('khóa KV thuộc máy chủ, mốc cron của cụm, khóa nhắc nhân vật', () => {
    const plan = { serverId: 'alpha', worldId: '', level: 'world' as const, status: 'wiping', roles: 1, users: 1, dms: 0, objects: 0, guilds: 0 };
    const ids = new Set(['dev_a']);
    expect(kvReason('srv:alpha:flags', plan, ids)).not.toBeNull();
    expect(kvReason('cron:done:wb:2026-11-01', plan, ids)).not.toBeNull();
    expect(kvReason('cron:done:s1/wb:2026-11-01', plan, ids)).toBeNull();
    expect(kvReason('note:dev_a:x', plan, ids)).not.toBeNull();
    expect(kvReason('push:bc:boss_new:2026-11-01', plan, ids)).toBeNull();
    expect(kvReason('servers', plan, ids)).toBeNull();
    expect(kvReason('cron:done:wb:2026-11-01', { ...plan, level: 'roles' }, ids)).toBeNull();
  });
});

describe('route', () => {
  it('400 confirm sai, 404 không có máy chủ, 409 cụm còn máy chủ gộp vào, 409 Đóng khi còn nhân vật', async () => {
    expect((await call('POST', '/v1/admin/servers/alpha/wipe', { confirm: 'alphx' })).status).toBe(400);
    expect((await call('POST', '/v1/admin/servers/alpha/wipe', {})).status).toBe(400);
    expect((await call('POST', '/v1/admin/servers/zz9/wipe', { confirm: 'zz9' })).status).toBe(404);
    expect((await call('POST', '/v1/admin/servers/zz9/check', {})).status).toBe(404);
    const s1 = await call('POST', '/v1/admin/servers/s1/wipe', { confirm: 's1', waitMs: 0 });
    expect(s1.status).toBe(409);
    expect(String(s1.body.error)).toContain('s3');
    expect((await call('POST', '/v1/admin/servers/alpha/close', { confirm: 'alpha' })).status).toBe(409);
    expect((await call('POST', '/v1/admin/servers/alpha/close', { confirm: 'x' })).status).toBe(400);
    expect((await call('POST', '/v1/admin/servers/zz9/close', { confirm: 'zz9' })).status).toBe(404);
    // S1 là cụm của S3 (merged, chưa closed): không Đóng được dù không tính nhân vật.
    await addServer('s4', 's1', 'open');
    expect((await call('POST', '/v1/admin/servers/s1/close', { confirm: 's1' })).status).toBe(409);
    await sql('DELETE FROM servers WHERE id = ?1', ['s4']);
  });
});

describe('xóa sạch', () => {
  let s1Before: Record<string, number> = {};
  let s1WorldBefore: Record<string, number> = {};

  it('xóa sạch Alpha: done, Dò rác 0, giữ tài khoản, một dòng audit hệ thống, S1 không mất gì', async () => {
    s1Before = await scopeRows('server_id', 's1');
    s1WorldBefore = await scopeRows('world_id', 's1');
    expect(s1Before['roles']).toBeGreaterThan(0);
    expect(hasData(await probe('WORLD_BOSS', `wb:${yesterday}`))).toBe(true);
    expect(hasData(await probe('PLAYER', A))).toBe(true);

    const job = await runJob('/v1/admin/servers/alpha/wipe', { confirm: 'alpha', waitMs: 0 });
    expect(job.errors).toEqual([]);
    expect(job.leftovers).toEqual([]);
    expect(job.state).toBe('done');
    expect(job.counts).toMatchObject({ d1Rows: 0, kvKeys: 0, objects: 0, roles: 2, rolesWiped: 2, dmsWiped: 1 });
    expect(job.counts['objectsWiped']).toBeGreaterThan(40);

    // D1: không còn dòng của Alpha, sổ đã xóa, máy chủ closed.
    expect(await scopeRows('server_id', 'alpha')).toEqual({});
    expect(await scopeRows('world_id', '')).toEqual({});
    expect(await count('SELECT COUNT(*) AS n FROM guilds WHERE id = ?1', [alphaGuild])).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM dm_threads WHERE player_id IN (?1, ?2)', [A, B])).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM player_bans WHERE player_id = ?1', [A])).toBe(1);
    const srv = (await sql('SELECT status, role_count, recommended FROM servers WHERE id = ?1', ['alpha']))[0];
    expect(srv).toEqual({ status: 'closed', role_count: 0, recommended: 0 });
    // Tài khoản giữ nguyên.
    expect(await count('SELECT COUNT(*) AS n FROM "user" WHERE id IN (?1, ?2)', [A, B])).toBe(2);
    expect(await count('SELECT COUNT(*) AS n FROM "session" WHERE userId IN (?1, ?2)', [A, B])).toBe(2);
    // Audit: một dòng hệ thống server_wipe, không còn log theo máy chủ Alpha.
    const audit = await sql("SELECT actor, target, detail, server_id FROM admin_audit WHERE action = 'server_wipe'");
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: 'qa@test', target: 'alpha', server_id: '' });
    expect(Object.keys(JSON.parse(audit[0].detail)).sort()).toEqual(['at', 'roles']);
    expect(JSON.parse(audit[0].detail).roles).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE server_id = 'alpha'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'test_all'")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM giftcodes WHERE code = 'G_ALL'")).toBe(1);
    // DO: nhân vật, chat riêng, DO cụm, DO cũ ngoài sổ đều rỗng.
    for (const [ns, name] of [['PLAYER', A], ['PLAYER', B], ['DIRECT_CHAT', A < B ? `dm:${A}~${B}` : `dm:${B}~${A}`], ['BOARD', 'tower:forever'],
      ['WORLD_BOSS', `wb:${today}`], ['WORLD_BOSS', `wb:${yesterday}`], ['LADDER', 'main'], ['WORLD_CHAT', 'room:1'], ['GUILD_WAR_HUB', 'main'],
      ['SUMMIT', `summit:${week}`], ['GUILD', `g:${alphaGuild}`], ['GUILD_PARTY', `gp:${alphaGuild}`]] as const) {
      expect(hasData(await probe(ns, name)), `${ns} ${name}`).toBe(false);
    }
    // KV.
    const keys = await kvKeys();
    expect(keys).not.toContain('srv:alpha:flags');
    expect(keys).not.toContain('cron:done:wb:2026-11-01');
    expect(keys).not.toContain(`note:${A}:x`);
    expect(keys).toEqual(expect.arrayContaining(['srv:s1:flags', 'cron:done:s1/wb:2026-11-01', `note:${bS1}:x`, 'push:bc:boss_new:2026-11-01']));

    // S1 không mất gì.
    expect(await scopeRows('server_id', 's1')).toEqual(s1Before);
    expect(await scopeRows('world_id', 's1')).toEqual(s1WorldBefore);
    for (const [ns, name] of [['PLAYER', bS1], ['BOARD', 's1/tower:forever'], ['WORLD_BOSS', `s1/wb:${today}`], ['LADDER', 's1/main'],
      ['WORLD_CHAT', 's1/room:1'], ['SUMMIT', `s1/summit:${week}`], ['GUILD', `g:${s1Guild}`]] as const) {
      expect(hasData(await probe(ns, name)), `${ns} ${name}`).toBe(true);
    }
  }, 180_000);

  it('Dò rác riêng sau xóa sạch ra 0; máy chủ closed không xóa, không đóng lại được', async () => {
    const job = await runJob('/v1/admin/servers/alpha/check', { waitMs: 0 });
    expect(job.kind).toBe('check');
    expect(job.leftovers).toEqual([]);
    expect(job.state).toBe('done');
    expect((await call('POST', '/v1/admin/servers/alpha/wipe', { confirm: 'alpha', waitMs: 0 })).status).toBe(409);
    expect((await call('POST', '/v1/admin/servers/alpha/close', { confirm: 'alpha' })).status).toBe(409);
    // Dò rác máy chủ đang chơi thì liệt kê dữ liệu còn (không xóa gì).
    const live = await runJob('/v1/admin/servers/s2/check', { waitMs: 0 });
    expect(live.state).toBe('leftovers');
    expect(live.leftovers.some(l => l.startsWith('D1 roles.server_id'))).toBe(true);
    expect(live.leftovers.some(l => l.startsWith(`DO PLAYER ${cS2}`))).toBe(true);
    expect(await count("SELECT COUNT(*) AS n FROM roles WHERE server_id = 's2'")).toBe(2);
  }, 120_000);

  it('xóa S3 đã gộp vào S1: mức nhân vật, dữ liệu cụm S1 giữ, nhân vật S3 rời bang và bảng', async () => {
    const worldBefore = await scopeRows('world_id', 's1');
    const topBefore = (await call('GET', `/test/top?name=${encodeURIComponent('s1/tower:forever')}`)).body as Array<{ playerId: string }>;
    expect(topBefore.map(e => e.playerId)).toEqual(expect.arrayContaining([bS1, S3_ROLE]));
    // Lịch sử hạng kỳ đã chốt của cụm cũ S3 (việc gộp giữ lại): xóa sạch S3 xóa theo.
    await sql("INSERT INTO board_periods (world_id, board, period, count, updated_at, closed_at, taken_at) VALUES ('s3', 'gate', '1', 1, 1, 2, 3)");
    await sql(`INSERT INTO board_snapshots (world_id, board, period, rank, player_id, name, score, power, at, taken_at)
      VALUES ('s3', 'gate', '1', 1, 'r_lichsu3', 'Lịch Sử', 9, 0, 1, 3)`);
    const job = await runJob('/v1/admin/servers/s3/wipe', { confirm: 's3', waitMs: 0 });
    expect(job.leftovers).toEqual([]);
    expect(job.state).toBe('done');
    expect(job.opts['level']).toBe('roles');
    expect(job.counts).toMatchObject({ roles: 1, rolesWiped: 1 });
    expect(job.counts['objectsWiped'] ?? 0).toBe(0);
    expect(hasData(await probe('PLAYER', S3_ROLE))).toBe(false);
    expect(await count('SELECT COUNT(*) AS n FROM roles WHERE server_id = ?1', ['s3'])).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM board_periods WHERE world_id = 's3'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM board_snapshots WHERE world_id = 's3'")).toBe(0);
    expect(job.errors.filter(e => e.startsWith('gỡ nhân vật'))).toEqual([]);
    expect(await count('SELECT COUNT(*) AS n FROM guild_players WHERE player_id = ?1', [S3_ROLE])).toBe(0);
    const top = (await call('GET', `/test/top?name=${encodeURIComponent('s1/tower:forever')}`)).body as Array<{ playerId: string }>;
    expect(top.map(e => e.playerId)).toContain(bS1);
    expect(top.map(e => e.playerId)).not.toContain(S3_ROLE);
    // Dữ liệu cụm S1 còn (bang S1 bớt một thành viên).
    const after = await scopeRows('world_id', 's1');
    expect(Object.keys(after).sort()).toEqual(Object.keys(worldBefore).sort());
    expect(after['guilds']).toBe(worldBefore['guilds']);
    expect(await count('SELECT COUNT(*) AS n FROM guilds WHERE id = ?1', [s1Guild])).toBe(1);
    expect(hasData(await probe('GUILD', `g:${s1Guild}`))).toBe(true);
    expect((await sql('SELECT status FROM servers WHERE id = ?1', ['s3']))[0].status).toBe('closed');
    expect(await count('SELECT COUNT(*) AS n FROM roles WHERE server_id = ?1', ['s1'])).toBe(1);
    // S3 đã đóng thì S1 hết bị chặn vì dùng chung cụm (chỉ thử route giao việc 409 khác lý do: không thử chạy).
  }, 120_000);

  it('xóa S2 với deleteOrphanAccounts: tài khoản chỉ có nhân vật ở S2 bị xóa, tài khoản còn nhân vật ở S1 giữ', async () => {
    const job = await runJob('/v1/admin/servers/s2/wipe', { confirm: 's2', waitMs: 0, deleteOrphanAccounts: true });
    expect(job.leftovers).toEqual([]);
    expect(job.state).toBe('done');
    expect(job.counts).toMatchObject({ roles: 2, accounts: 1, accountsKept: 1 });
    expect(await count('SELECT COUNT(*) AS n FROM "user" WHERE id = ?1', ['dev_c'])).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM "session" WHERE userId = ?1', ['dev_c'])).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM "user" WHERE id = ?1', [B])).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM "session" WHERE userId = ?1', [B])).toBe(1);
    expect(await count('SELECT COUNT(*) AS n FROM roles WHERE role_id = ?1', [bS1])).toBe(1);
    expect(hasData(await probe('PLAYER', bS2))).toBe(false);
    expect(hasData(await probe('PLAYER', cS2))).toBe(false);
    expect(hasData(await probe('BOARD', 's2/tower:forever'))).toBe(false);
    expect(hasData(await probe('PLAYER', bS1))).toBe(true);
    expect(await count("SELECT COUNT(*) AS n FROM account_deletions WHERE userId = 'dev_c'")).toBe(0);
  }, 120_000);
});

describe('Đóng và việc bận', () => {
  it('Đóng máy chủ rỗng trả AdminServerRow closed, audit server_close; việc nền đang bận thì 409', async () => {
    await addServer('s5', 's5');
    const r = await call('POST', '/v1/admin/servers/s5/close', { confirm: 's5' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ id: 's5', status: 'closed', roleCount: 0, active1d: 0, active7d: 0, payers: 0 });
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'server_close' AND target = 's5' AND server_id = ''")).toBe(1);
    expect((await call('POST', '/v1/admin/servers/s5/close', { confirm: 's5' })).status).toBe(409);

    // Máy chủ đang wiping (việc trước dừng giữa chừng) được giao lại và chạy tới closed.
    await addServer('s7', 's7', 'wiping');
    const again = await runJob('/v1/admin/servers/s7/wipe', { confirm: 's7', waitMs: 0 });
    expect(again.state).toBe('done');
    expect((await sql('SELECT status FROM servers WHERE id = ?1', ['s7']))[0].status).toBe('closed');

    // Việc chờ hết đệm lâu (waitMs tối đa ở dev là giá trị mặc định) giữ ServerOpsActor bận.
    await addServer('s6', 's6');
    const w = await call('POST', '/v1/admin/servers/s6/wipe', { confirm: 's6', waitMs: 60_000 });
    expect(w.status, JSON.stringify(w.body)).toBe(200);
    expect((await call('POST', '/v1/admin/servers/s1/check', {})).status).toBe(409);
    expect((await call('POST', '/v1/admin/servers/s1/wipe', { confirm: 's1', waitMs: 0 })).status).toBe(409);
    expect((await call('POST', '/v1/admin/servers/s6/close', { confirm: 's6' })).status).toBe(409);
    expect(await count("SELECT COUNT(*) AS n FROM admin_audit WHERE action = 'server_wipe_start' AND server_id = ''")).toBe(5);
  }, 60_000);
});
