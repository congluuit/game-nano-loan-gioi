// Người chơi ảo trong workerd thật qua createTestHarness: cổng chặn (production, VIRTUAL_PLAYERS khác "1"),
// tạo 20 người (2 lô) thấy trong danh sách và trên bậc thang Đấu trường, getState đọc được hồ sơ, admin tìm thấy người ảo,
// không vào phễu D1; xóa theo lô rồi xóa hết, dò rác rỗng, D1 sạch; người ảo đã xóa không bị dựng lại.
// Phần thuần (không cần workerd): track, noteSessionDay, hook analytics, noteFunnel bỏ người ảo; BoardCore.removeIds.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type {
  AdminVirtualCheckResponse, AdminVirtualCreateResponse, AdminVirtualDeleteResponse, AdminVirtualListResponse, BoardEntry, CmdResult,
  PlayerState, StateResponse
} from '@nxt/core';
import { defaultContent, isUnlocked } from '@nxt/core';
import { arenaData } from '@nxt/data';
import { track } from '../src/analytics';
import { analyticsHook, noteSessionDay } from '../src/objects/hooks/analytics';
import type { HookEnv } from '../src/objects/hooks/types';
import { noteFunnel } from '../src/funnels/actor';
import { BoardCore } from '../src/objects/board-core';
import type { BoardMeta, BoardRow, BoardStore } from '../src/objects/board-core';
import { boardName, boardPeriod } from '../src/names';
import { pickVirtualName } from '../src/virtual/players';
import { virtualBlocked } from '../src/virtual/gate';
import { TOKEN } from './admin-harness';

let server: TestHarness;

interface Http { status: number; body: any }

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Http> {
  const res = await server.fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) })
  });
  const text = await res.text();
  let parsed: unknown = text;
  try { parsed = JSON.parse(text); } catch { /* giữ chữ */ }
  return { status: res.status, body: parsed };
}
const admin = (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
  call(method, `/v1/admin${path}`, body, { 'X-Admin-Token': TOKEN, ...extra });
const sql = async (q: string, params: unknown[] = []) => (await call('POST', '/test/sql', { sql: q, params })).body.results as any[];
const towerBoard = () => boardName('tower', boardPeriod('tower', Date.now()));
/** Đấu trường là bậc thang (ArenaLadder), bảng điểm arena cũ thôi nhận người mới. */
const ladderIds = async () => (await call('GET', '/test/ladder?prefix=v_')).body as string[];
/** Người ảo đã qua ải mở Đấu trường (chỉ họ lên bậc thang, như người thật). */
const arenaOpen = async (ids: string[]) => {
  const out: string[] = [];
  for (const id of ids) {
    const s = (await call('GET', `/test/state?id=${id}`)).body as StateResponse;
    if (isUnlocked(arenaData.feature, s.state, defaultContent())) out.push(id);
  }
  return out;
};
const boardIds = async (name: string) => ((await call('GET', `/test/board?name=${encodeURIComponent(name)}`)).body as BoardEntry[]).map(e => e.playerId);
const virtualOn = (ids: string[]) => ids.filter(id => id.startsWith('v_'));

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-virtual-test',
        main: './test/virtual-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: {
          ENV_NAME: 'dev', VIRTUAL_PLAYERS: '1', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300', ACCESS_TEAM_DOMAIN: '',
          ACCESS_AUD: '', TRUST_CLIENT_FLAGS: '1'
        },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'GUILD', class_name: 'GuildActor' }, { name: 'LADDER', class_name: 'ArenaLadder' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'SeasonLeaderboard', 'GuildActor', 'ArenaLadder'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-virtual-test', database_id: 'nxt-virtual-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-virtual-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

describe('cổng bật', () => {
  it('virtualBlocked: production luôn chặn, dev và staging cần VIRTUAL_PLAYERS=1', () => {
    expect(virtualBlocked({ ENV_NAME: 'production', VIRTUAL_PLAYERS: '1' })).toMatch(/production/);
    expect(virtualBlocked({ ENV_NAME: 'staging', VIRTUAL_PLAYERS: '0' })).toBeTruthy();
    expect(virtualBlocked({ ENV_NAME: 'dev' })).toBeTruthy();
    expect(virtualBlocked({ ENV_NAME: 'staging', VIRTUAL_PLAYERS: '1' })).toBeNull();
  });

  it('production và VIRTUAL_PLAYERS khác "1" bị 403 virtual_off, GET danh sách trả allowed false', async () => {
    const cases: Record<string, string>[] = [{ 'X-Test-Env': 'production' }, { 'X-Test-Virtual': '0' }, { 'X-Test-Env': 'staging', 'X-Test-Virtual': 'true' }];
    // X-Admin-Token không nhận ở production (401): thử thêm cổng ảo trên /raw như khi admin đã qua Access.
    expect((await admin('POST', '/virtual', { count: 1 }, cases[0])).status).toBe(401);
    for (const h of cases) {
      const raw = await call('POST', '/raw/v1/admin/virtual', { count: 1 }, h);
      expect(raw.status).toBe(403);
      expect(raw.body.code).toBe('virtual_off');
      expect((await call('DELETE', '/raw/v1/admin/virtual', undefined, h)).status).toBe(403);
      const rawList = await call('GET', '/raw/v1/admin/virtual', undefined, h);
      expect(rawList.body.allowed).toBe(false);
      if (h['X-Test-Env'] === 'production') continue;
      const post = await admin('POST', '/virtual', { count: 1 }, h);
      expect(post.status).toBe(403);
      expect(post.body.code).toBe('virtual_off');
      expect((await admin('DELETE', '/virtual', undefined, h)).status).toBe(403);
      expect((await admin('GET', '/virtual/check', undefined, h)).status).toBe(403);
      expect((await admin('POST', '/virtual/action', { action: 'chat', target: { all: true } }, h)).status).toBe(403);
      const list = await admin('GET', '/virtual', undefined, h);
      expect(list.status).toBe(200);
      expect(list.body.allowed).toBe(false);
      expect(list.body.rows).toEqual([]);
    }
    expect((await sql('SELECT COUNT(*) AS n FROM virtual_players'))[0].n).toBe(0);
  });
});

describe('vòng đời người chơi ảo', () => {
  let first: AdminVirtualCreateResponse;
  let second: AdminVirtualCreateResponse;

  it('tạo 2 lô 10 người: id v_<lô>_<n>, tên không trùng trong lô, D1 có dòng', async () => {
    first = (await call('POST', '/test/create', { count: 10, day: 7, batch: 'loa' })).body;
    expect(first.batch).toBe('loa');
    expect(first.failed).toEqual([]);
    expect(first.created).toEqual(Array.from({ length: 10 }, (_, i) => `v_loa_${i + 1}`));
    // Lô thứ hai: server sinh mã lô, trộn ngày, xin 1 bang ảo (social.ts còn stub thì lỗi vào failed, không hỏng cả lô).
    second = (await call('POST', '/test/create', { count: 10, days: [1, 14, 30], guilds: 1 })).body;
    expect(second.batch).toMatch(/^[a-z0-9]{1,12}$/);
    expect(second.created).toHaveLength(10);
    expect(second.failed.filter(f => f.id)).toEqual([]);
    const rows = await sql('SELECT id, name, batch FROM virtual_players ORDER BY id');
    expect(rows).toHaveLength(20);
    for (const b of [first.batch, second.batch]) {
      const names = rows.filter(r => r.batch === b).map(r => r.name);
      expect(new Set(names).size).toBe(10);
    }
    console.log('virtualState tạm (core chưa làm):', (await call('GET', '/test/info')).body.usedFallback);
  });

  it('tạo thêm vào lô có sẵn nối tiếp số thứ tự', async () => {
    const r: AdminVirtualCreateResponse = (await call('POST', '/test/create', { count: 2, batch: 'loa' })).body;
    expect(r.created).toEqual(['v_loa_11', 'v_loa_12']);
    const d: AdminVirtualDeleteResponse = (await admin('DELETE', '/virtual?id=v_loa_12')).body;
    expect(d.deleted).toBe(1);
    const d2: AdminVirtualDeleteResponse = (await admin('DELETE', '/virtual?id=v_loa_11')).body;
    expect(d2.deleted).toBe(1);
  });

  it('danh sách thấy 20 người, 2 lô, hồ sơ lấy từ PlayerActor', async () => {
    const res = await admin('GET', '/virtual');
    expect(res.status).toBe(200);
    const list = res.body as AdminVirtualListResponse;
    expect(list.allowed).toBe(true);
    expect(list.total).toBe(20);
    expect(list.rows).toHaveLength(20);
    expect(list.batches.map(b => b.batch).sort()).toEqual([first.batch, second.batch].sort());
    expect(list.batches.every(b => b.count === 10)).toBe(true);
    expect(list.config).toHaveProperty('enabled');
    const one = list.rows.find(r => r.playerId === 'v_loa_1')!;
    expect(one.batch).toBe('loa');
    expect(one.day).toBe(7);
    expect(one.name).toBeTruthy();
    const byBatch = await admin('GET', `/virtual?batch=${first.batch}`);
    expect(byBatch.body.rows).toHaveLength(10);
    const byName = await admin('GET', `/virtual?q=${encodeURIComponent(one.name)}`);
    expect(byName.body.rows.map((r: { playerId: string }) => r.playerId)).toContain('v_loa_1');
  });

  it('người ảo đứng trên bảng Đấu trường kỳ hiện tại (và Tháp)', async () => {
    const arena = await ladderIds();
    const open = await arenaOpen([...first.created, ...second.created]);
    expect(open.length).toBeGreaterThanOrEqual(10);
    expect(arena.sort()).toEqual(open.sort());
    expect(virtualOn(await boardIds(towerBoard())).length).toBe(20);
  });

  it('getState đọc được hồ sơ, có cờ account.virtual; không vào phễu D1', async () => {
    const st = await call('GET', '/test/state?id=v_loa_3');
    expect(st.status).toBe(200);
    const state = (st.body as StateResponse).state;
    const row = (await sql('SELECT name FROM virtual_players WHERE id = ?', ['v_loa_3']))[0];
    expect(state.profile.name).toBe(row.name);
    expect(state.account.virtual?.batch).toBe('loa');
    expect(state.arena.season).toBeGreaterThan(0);
    await new Promise(r => setTimeout(r, 300));
    for (const t of ['funnel_players', 'funnel_days', 'funnel_ftue', 'funnel_exps', 'beta_welcome']) {
      expect((await sql(`SELECT COUNT(*) AS n FROM ${t} WHERE player_id LIKE 'v\\_%' ESCAPE '\\'`))[0].n).toBe(0);
    }
  });

  it('admin tìm người chơi thấy người ảo, chi tiết mở được', async () => {
    const found = await admin('GET', '/players?q=v_loa_');
    expect(found.status).toBe(200);
    const ids = found.body.players.map((p: { playerId: string }) => p.playerId);
    expect(ids).toContain('v_loa_1');
    const p = found.body.players.find((x: { playerId: string }) => x.playerId === 'v_loa_1');
    expect(p.isGuest).toBe(false);
    expect(p.virtual).toBe(true);
    const detail = await admin('GET', '/players/v_loa_1');
    expect(detail.status).toBe(200);
    expect(detail.body.providers).toEqual(['virtual']);
    expect((detail.body.state as PlayerState).account.virtual?.batch).toBe('loa');
  });

  it('dò rác thấy chỗ sót giả, người còn sống không tính', async () => {
    expect(((await admin('GET', '/virtual/check')).body as AdminVirtualCheckResponse).leftovers).toEqual([]);
    await sql('INSERT INTO guild_players (player_id, guild_id, joined_at) VALUES (?, ?, ?)', ['v_ma_1', 'g_khong', 1]);
    await call('PUT', '/test/kv?key=nhac:v_ma_2', 'x');
    const check: AdminVirtualCheckResponse = (await admin('GET', '/virtual/check')).body;
    expect(check.leftovers.some(l => l.includes('guild_players'))).toBe(true);
    expect(check.leftovers.some(l => l.startsWith('KV'))).toBe(true);
    await sql("DELETE FROM guild_players WHERE player_id = 'v_ma_1'");
  });

  it('xóa theo lô: còn lô kia, bảng xếp hạng bớt đúng lô', async () => {
    const res = await admin('DELETE', `/virtual?batch=${first.batch}`);
    expect(res.status).toBe(200);
    const d = res.body as AdminVirtualDeleteResponse;
    expect(d.deleted).toBe(10);
    expect(d.failed).toEqual([]);
    expect((await admin('GET', '/virtual')).body.total).toBe(10);
    expect((await ladderIds()).sort()).toEqual((await arenaOpen(second.created)).sort());
    expect(virtualOn(await boardIds(towerBoard())).length).toBe(10);
    const check: AdminVirtualCheckResponse = (await admin('GET', '/virtual/check')).body;
    expect(check.leftovers.filter(l => !l.startsWith('KV'))).toEqual([]);
  });

  it('xóa hết: dò rác rỗng, D1 sạch, người đã xóa không bị dựng lại', async () => {
    const d: AdminVirtualDeleteResponse = (await admin('DELETE', '/virtual')).body;
    expect(d.deleted).toBe(10);
    expect(d.failed).toEqual([]);
    expect(await ladderIds()).toEqual([]);
    expect(virtualOn(await boardIds(towerBoard()))).toEqual([]);
    for (const t of ['virtual_players', 'virtual_guilds']) expect((await sql(`SELECT COUNT(*) AS n FROM ${t}`))[0].n).toBe(0);
    for (const t of ['guild_players', 'guild_applications', 'player_bans', 'push_tokens', 'board_snapshots']) {
      expect((await sql(`SELECT COUNT(*) AS n FROM ${t} WHERE player_id LIKE 'v\\_%' ESCAPE '\\'`))[0].n).toBe(0);
    }
    expect((await sql("SELECT COUNT(*) AS n FROM guilds WHERE leader_id LIKE 'v\\_%' ESCAPE '\\'"))[0].n).toBe(0);
    // Khóa KV giả của bài dò rác vẫn còn: báo đúng một dòng KV, ngoài ra rỗng.
    const check: AdminVirtualCheckResponse = (await admin('GET', '/virtual/check')).body;
    expect(check.leftovers).toHaveLength(1);
    expect(check.leftovers[0]).toMatch(/^KV: 1 khóa/);
    const st = await call('GET', '/test/state?id=v_loa_1');
    expect(st.status).toBe(500);
    expect(st.body.error).toContain('không tồn tại');
    expect((await admin('GET', '/virtual')).body.total).toBe(0);
  });

  // Lô người ảo thuộc một máy chủ, có dòng roles; xóa lô xóa dòng roles.
  it('lô theo máy chủ: dòng roles, lọc theo máy chủ, xóa sạch roles', async () => {
    await sql(`INSERT OR REPLACE INTO servers (id, name, world_id, status, capacity, created_at, updated_at)
      VALUES ('s1', 'S1', 's1', 'open', 5000, 1, 1)`);
    await call('POST', '/test/forget');
    const bad = await admin('POST', '/virtual', { count: 1, serverId: 'zz' });
    expect(bad.status).toBe(400);
    const r: AdminVirtualCreateResponse = (await call('POST', '/test/create', { count: 3, batch: 'srv', serverId: 's1' })).body;
    expect(r.failed).toEqual([]);
    expect(r.created).toHaveLength(3);
    const rows = await sql("SELECT role_id, user_id, server_id, world_id, name FROM roles WHERE role_id LIKE 'v\\_srv\\_%' ESCAPE '\\' ORDER BY role_id");
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({ user_id: row.role_id, server_id: 's1', world_id: 's1' });
      expect(row.name).toBeTruthy();
    }
    // Không tính vào sức chứa của máy chủ.
    expect((await sql("SELECT role_count FROM servers WHERE id = 's1'"))[0].role_count).toBe(0);
    const list = (await admin('GET', '/virtual?server=s1')).body as AdminVirtualListResponse;
    expect(list.rows.map(x => x.playerId).sort()).toEqual([...r.created].sort());
    expect(list.rows.every(x => (x as unknown as { serverId: string }).serverId === 's1')).toBe(true);
    expect((await admin('GET', '/virtual?server=alpha')).body.rows).toEqual([]);
    const d: AdminVirtualDeleteResponse = (await admin('DELETE', '/virtual?batch=srv')).body;
    expect(d.deleted).toBe(3);
    expect(d.failed).toEqual([]);
    expect((await sql("SELECT COUNT(*) AS n FROM roles WHERE role_id LIKE 'v\\_%' ESCAPE '\\'"))[0].n).toBe(0);
    const check: AdminVirtualCheckResponse = (await admin('GET', '/virtual/check')).body;
    expect(check.leftovers.filter(l => !l.startsWith('KV'))).toEqual([]);
  });
});

// Phần thuần

const fakeDataset = () => {
  const points: AnalyticsEngineDataPoint[] = [];
  return { points, writeDataPoint: (p: AnalyticsEngineDataPoint) => { points.push(p); } };
};
/** SQLite giả: người ảo phải bị bỏ trước khi chạm tới SQL. */
const noSql = { exec: () => { throw new Error('không được chạm SQL'); } } as unknown as SqlStorage;
const vState = { profile: { createdAt: 1 }, account: { importedAt: 0, importFlags: [], virtual: { batch: 'a', day: 1, createdAt: 1 } } } as unknown as PlayerState;
const realState = { profile: { createdAt: 1 }, account: { importedAt: 0, importFlags: [] } } as unknown as PlayerState;
const hookEnv = (ds: ReturnType<typeof fakeDataset>, playerId: string): HookEnv =>
  ({ env: { ANALYTICS: ds, DB: {} } as unknown as HookEnv['env'], playerId, serverId: 'alpha', worldId: '', sql: noSql, now: Date.UTC(2026, 10, 5) });

describe('người ảo không vào số liệu', () => {
  it('track bỏ id v_, vẫn ghi người thật', () => {
    const ds = fakeDataset();
    const env = { ANALYTICS: ds as unknown as AnalyticsEngineDataset };
    track(env, { name: 'stage_clear', playerId: 'v_a_1', tags: ['1'], values: [5] });
    expect(ds.points).toHaveLength(0);
    track(env, { name: 'stage_clear', playerId: 'u1', tags: ['1'], values: [5] });
    expect(ds.points).toHaveLength(1);
  });

  it('noteSessionDay, hook analytics, noteFunnel bỏ id v_ và state có cờ ảo', async () => {
    const ds = fakeDataset();
    expect(noteSessionDay(hookEnv(ds, 'v_a_1'), realState, 'state')).toBe(false);
    expect(noteSessionDay(hookEnv(ds, 'u1'), vState, 'state')).toBe(false);
    const res: CmdResult = { reward: [], cost: [], events: [{ type: 'product_bought', tags: { product: 'p', kind: 'k', price: 10 } }] } as unknown as CmdResult;
    await analyticsHook.publish!({ kind: 'daily_reset' }, vState, vState, res, hookEnv(ds, 'v_a_1'));
    await analyticsHook.reject!({ kind: 'submit_battle' } as never, vState, 'lệch', hookEnv(ds, 'v_a_1'));
    expect(ds.points).toHaveLength(0);
    const waits: Promise<unknown>[] = [];
    noteFunnel(hookEnv(ds, 'v_a_1'), null, realState, { waitUntil: p => { waits.push(p); } });
    noteFunnel(hookEnv(ds, 'u2'), { kind: 'set_tutorial_step', step: 'x', done: true } as never, vState, { waitUntil: p => { waits.push(p); } });
    expect(waits).toHaveLength(0);
    expect(ds.points).toHaveLength(0);
  });
});

class MemBoard implements BoardStore {
  rows = new Map<string, BoardRow>();
  meta: Partial<BoardMeta> = {};
  loadRows() { return [...this.rows.values()]; }
  saveRow(r: BoardRow) { this.rows.set(r.playerId, r); }
  deleteRow(id: string) { this.rows.delete(id); }
  loadMeta() { return this.meta; }
  saveMeta(m: BoardMeta) { this.meta = m; }
}

describe('BoardCore.removeIds', () => {
  it('gỡ người có trong bảng, cả khi bảng đã chốt; đánh dấu đổi', () => {
    const store = new MemBoard();
    const core = new BoardCore(store, 'max', 100);
    for (const [i, id] of ['u1', 'v_a_1', 'v_a_2', 'u2'].entries()) core.submit({ playerId: id, name: id, score: 10 - i, at: i }, 1);
    core.markSnapshot(2);
    core.close(3);
    expect(core.removeIds(['v_a_1', 'v_a_2', 'v_khong'], 4)).toBe(2);
    expect(core.top(10).map(e => e.playerId)).toEqual(['u1', 'u2']);
    expect(core.top(10).map(e => e.rank)).toEqual([1, 2]);
    expect([...store.rows.keys()].sort()).toEqual(['u1', 'u2']);
    expect(core.info.dirty).toBe(true);
    expect(core.removeIds(['v_a_1'], 5)).toBe(0);
  });

  it('pickVirtualName không trùng trong lô', () => {
    const used = new Set<string>();
    for (let i = 0; i < 300; i++) pickVirtualName(used);
    expect(used.size).toBe(300);
  });
});
