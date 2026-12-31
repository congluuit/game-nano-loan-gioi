// Gộp máy chủ trong workerd thật qua createTestHarness, D1 đủ migration. Dựng S1, S2 (mỗi
// máy chủ một cụm), mỗi bên vài nhân vật thật (X-Dev-Player), một tài khoản có nhân vật ở cả hai, một tên nhân vật trùng, hai bang
// trùng tên (bang S2 ít người hoạt động hơn), điểm bảng xếp hạng, ghế bậc thang, máu Boss Sự Kiện; rồi gộp S2 vào S1 (waitMs 0):
// xem trước đúng, blockers chặn 409, việc chạy xong done, tên đổi có hậu tố và thư, bang đổi tên miễn phí một lần, bảng và bậc
// thang S1 có người hai cụm, S2 merged nhưng người S2 vẫn chơi và hook đẩy vào cụm S1, DO cụm S2 dò ra 0.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { roleNameKey, stateHash } from '@nxt/core';
import type {
  CmdResponse, Command, CreateRoleResponse, GuildMeResponse, MergePreview, PlayerState, RolesResponse, ServerOpJob, ServersResponse,
  StateResponse
} from '@nxt/core';
import { boardName, boardPeriod, worldName } from '../src/names';
import { interleave } from '../src/servers/ops/merge-ladder';
import { suffixedName } from '../src/servers/ops/merge-names';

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
const who = (user: string, role?: string): Record<string, string> => ({ 'X-Dev-Player': user, ...(role ? { 'X-Role': role } : {}) });
const peek = async (id: string) => (await call('GET', `/test/peek?id=${encodeURIComponent(id)}`)).body as PlayerState;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const ladder = async (world: string, m: string, ...args: unknown[]) => (await call('POST', `/test/ladder?world=${world}&m=${m}`, { args })).body;
const boardTop = async (name: string) => (await call('GET', `/test/board-top?name=${encodeURIComponent(name)}`)).body as { playerId: string; name: string; score: number }[];
const probe = async (ns: string, name: string) => (await call('GET', `/test/probe?ns=${ns}&name=${encodeURIComponent(name)}`)).body as { keys: number; rows: number; alarm: boolean };

async function createRole(user: string, serverId: string): Promise<string> {
  const r = await call('POST', '/v1/roles', { serverId }, who(user));
  expect(r.status).toBe(200);
  return (r.body as CreateRoleResponse).role.roleId;
}

async function cmd(user: string, role: string, c: Command): Promise<CmdResponse> {
  const st = await call('GET', '/v1/state', undefined, who(user, role));
  expect(st.status).toBe(200);
  const s = (st.body as StateResponse).state;
  const r = await call('POST', '/v1/cmd', { cmdId: `${c.kind}-${Math.random().toString(36).slice(2)}`, cmd: c, baseHash: stateHash(s) }, who(user, role));
  return r.body as CmdResponse;
}

async function ok(user: string, role: string, c: Command): Promise<void> {
  const r = await cmd(user, role, c);
  if (!r.ok) throw new Error(`${c.kind} của ${user}: ${(r as { error?: string }).error}`);
}

async function addServer(id: string): Promise<void> {
  await sql(
    `INSERT OR REPLACE INTO servers (id, name, world_id, status, capacity, role_count, open_at, recommended, perks_json, created_at, updated_at)
     VALUES (?1, ?2, ?1, 'open', 5000, 0, ?3, 0, '{}', ?3, ?3)`,
    [id, id.toUpperCase(), Date.now()]
  );
}

/** Người có thể lập bang: qua ải yêu cầu, đủ phí. */
async function guildReady(user: string, role: string): Promise<void> {
  await ok(user, role, { kind: 'dev_set_cleared', stage: 40 } as Command);
  await ok(user, role, { kind: 'dev_grant', reward: [{ item: 'kimcuong', qty: 2000 }] } as Command);
}

const roles = { a1: '', b1: '', a2: '', c2: '', e2: '' };
let jobId = '';
let ladderBefore = { s1: 0, s2Players: 0 };
const tower = (w: string) => worldName(w, boardName('tower', 'forever'));
const gate = (w: string) => worldName(w, boardName('gate', boardPeriod('gate', Date.now())));

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-server-merge-test',
        main: './test/server-merge-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', TRUST_CLIENT_FLAGS: '1', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' },
        durable_objects: {
          bindings: [
            { name: 'SERVER_OPS', class_name: 'ServerOpsActor' }, { name: 'PLAYER', class_name: 'PlayerActor' },
            { name: 'BOARD', class_name: 'SeasonLeaderboard' }, { name: 'LADDER', class_name: 'ArenaLadder' },
            { name: 'GUILD', class_name: 'GuildActor' }, { name: 'GUILD_WAR_HUB', class_name: 'GuildWarHub' },
            { name: 'GUILD_WAR', class_name: 'GuildWarActor' }, { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'WORLD_CHAT', class_name: 'WorldChat' }, { name: 'SUMMIT', class_name: 'SummitActor' }
          ]
        },
        migrations: [{
          tag: 'v1',
          new_sqlite_classes: ['ServerOpsActor', 'PlayerActor', 'SeasonLeaderboard', 'ArenaLadder', 'GuildActor', 'GuildWarHub', 'GuildWarActor',
            'WorldBoss', 'WorldChat', 'SummitActor']
        }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-server-merge-test', database_id: 'nxt-server-merge-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-server-merge-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  await addServer('s1');
  await addServer('s2');

  // S1: a1 (TrieuVan, lập bang Long Mon), b1 (vào bang). S2: a2 (cùng tài khoản a, tên trieuvan trùng a1), c2 (lập bang Long Mon),
  // e2 (chưa mở Đấu trường, dùng để thử hook sau gộp).
  roles.a1 = await createRole('a', 's1');
  roles.b1 = await createRole('b', 's1');
  roles.a2 = await createRole('a', 's2');
  roles.c2 = await createRole('c', 's2');
  roles.e2 = await createRole('e', 's2');
  await ok('a', roles.a1, { kind: 'name_start', name: 'TrieuVan' } as Command);
  await ok('b', roles.b1, { kind: 'name_start', name: 'LuBo' } as Command);
  await ok('a', roles.a2, { kind: 'name_start', name: 'trieuvan' } as Command);
  await ok('c', roles.c2, { kind: 'name_start', name: 'DieuThuyen' } as Command);
  await ok('e', roles.e2, { kind: 'name_start', name: 'QuanVu' } as Command);

  await guildReady('a', roles.a1);
  await guildReady('b', roles.b1);
  await guildReady('c', roles.c2);
  const g1 = await call('POST', '/v1/guild/create', { name: 'Long Mon', badge: 'but_long' }, who('a', roles.a1));
  expect(g1.status, JSON.stringify(g1.body)).toBe(200);
  const g1Id = (g1.body as GuildMeResponse).guild!.id;
  expect((await call('POST', '/v1/guild/join', { guildId: g1Id }, who('b', roles.b1))).status).toBe(200);
  const g2 = await call('POST', '/v1/guild/create', { name: 'long mon', badge: 'quat_mo' }, who('c', roles.c2));
  expect(g2.status, JSON.stringify(g2.body)).toBe(200);

  // Bảng xếp hạng: Tháp (trọn đời) và Giữ Cổng tuần này của hai cụm.
  const put = (name: string, playerId: string, n: string, score: number) => call('POST', `/test/board?name=${encodeURIComponent(name)}`, { playerId, name: n, score });
  await put(tower('s1'), roles.a1, 'TrieuVan', 50);
  await put(tower('s1'), roles.b1, 'LuBo', 30);
  await put(tower('s2'), roles.a2, 'trieuvan', 40);
  await put(tower('s2'), roles.c2, 'DieuThuyen', 60);
  await put(gate('s2'), roles.c2, 'DieuThuyen', 7);

  // Bậc thang: hai cụm đều 1.000 ghế bot; lx1 ở S1, lx2a, lx2b ở S2; lx2a thắng lên ghế 5 của S2.
  const entry = (playerId: string) => ({ playerId, name: playerId, power: 100, team: [] });
  await ladder('s1', 'join', entry('lx1'));
  await ladder('s2', 'join', entry('lx2a'));
  await ladder('s2', 'join', entry('lx2b'));
  expect(await ladder('s2', 'lock', 'lx2a', 5)).not.toBeNull();
  expect((await ladder('s2', 'resolve', 'lx2a', 5, true, Date.now())).swapped).toBe(true);
  ladderBefore = { s1: (await ladder('s1', 'info')).seats, s2Players: (await ladder('s2', 'info')).players };

  // Boss Sự Kiện: cùng lượt ở hai cụm (cộng máu), một lượt chỉ có ở S2 (đổi cụm).
  const now = Date.now();
  await sql(`INSERT INTO event_boss (world_id, event_id, run, hp_max, hp_lost, fighters, created_at, updated_at) VALUES
    ('s1', 'tet', 'tet@2027-02-05', 1000, 100, 2, ?1, ?1), ('s2', 'tet', 'tet@2027-02-05', 500, 50, 1, ?1, ?1),
    ('s2', 'noel', 'noel@2026-12-20', 300, 30, 1, ?1, ?1)`, [now]);
  await sql(`INSERT INTO event_boss_hits (world_id, event_id, run, player_id, damage, fights, at) VALUES ('s2', 'tet', 'tet@2027-02-05', ?1, 50, 1, ?2)`, [roles.c2, now]);
  await sql("INSERT INTO dorm_points (player_id, server_id, points, updated_at) VALUES (?1, 's1', 40, ?3), (?2, 's2', 70, ?3)", [roles.b1, roles.c2, now]);
}, 120_000);

afterAll(async () => { await server?.close(); });

describe('phần thuần', () => {
  it('hậu tố tên và số khi vẫn trùng, không quá 40 ký tự', () => {
    expect(suffixedName('TrieuVan', '.S2', 1)).toBe('TrieuVan.S2');
    expect(suffixedName('TrieuVan', '.S2', 3)).toBe('TrieuVan.S2.3');
    expect([...suffixedName('x'.repeat(60), '.S12', 2)].length).toBe(40);
  });
  it('xếp xen theo hạng, cùng hạng thì cụm đích trước', () => {
    const a = [1, 2, 3, 4].map(rank => ({ rank, id: `d${rank}` }));
    const b = [{ rank: 2, id: 's2' }, { rank: 9, id: 's9' }];
    expect(interleave(a, b).map(x => x.id)).toEqual(['d1', 'd2', 's2', 'd3', 'd4', 's9']);
  });
});

describe('gộp S2 vào S1', () => {
  it('xem trước: số nhân vật, tài khoản hai bên, tên trùng, bang trùng', async () => {
    const r = await call('GET', '/v1/admin/servers/merge-preview?from=s2&into=s1');
    expect(r.status).toBe(200);
    const p = r.body as MergePreview;
    expect(p.blockers).toEqual([]);
    expect(p.ok).toBe(true);
    expect(p.worldId).toBe('s1');
    expect(p.fromRoles).toBe(3);
    expect(p.intoRoles).toBe(2);
    expect(p.sameAccount).toBe(1);
    expect(p.fromGuilds).toBe(1);
    expect(p.intoGuilds).toBe(1);
    expect(p.nameClashes).toEqual([{ roleId: roles.a2, serverId: 's2', name: 'trieuvan', newName: 'trieuvan.S2', virtual: false }]);
    expect(p.guildClashes).toHaveLength(1);
    expect(p.guildClashes[0]).toMatchObject({ name: 'long mon', renameServerId: 's2', keepServerId: 's1', keepActive: 2, renameActive: 1, newName: 'long mon.S2' });
  });

  it('blockers chặn: trùng máy chủ, máy chủ không có, confirm sai', async () => {
    const same = (await call('GET', '/v1/admin/servers/merge-preview?from=s2&into=s2')).body as MergePreview;
    expect(same.ok).toBe(false);
    expect(same.blockers.length).toBeGreaterThan(0);
    const missing = await call('POST', '/v1/admin/servers/merge', { fromId: 's2', intoId: 's9', confirm: 's2' });
    expect(missing.status).toBe(409);
    expect(missing.body.blockers.join(' ')).toContain('s9');
    expect((await call('POST', '/v1/admin/servers/merge', { fromId: 's2', intoId: 's1', confirm: 's1' })).status).toBe(400);
  });

  it('chạy việc gộp tới done', async () => {
    // Lịch sử hạng một kỳ đã chốt của cụm S2 (giữ lại sau gộp).
    await sql(`INSERT INTO board_periods (world_id, board, period, count, updated_at, closed_at, taken_at) VALUES ('s2', 'gate', '1', 1, 1, 2, 3)`);
    await sql(`INSERT INTO board_snapshots (world_id, board, period, rank, player_id, name, score, power, at, taken_at)
      VALUES ('s2', 'gate', '1', 1, 'r_lichsu', 'Lịch Sử', 9, 0, 1, 3)`);
    const r = await call('POST', '/v1/admin/servers/merge', { fromId: 's2', intoId: 's1', confirm: 's2', waitMs: 0 });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    jobId = (r.body as ServerOpJob).id;
    let job = r.body as ServerOpJob;
    for (let i = 0; i < 200 && !job.finishedAt; i++) {
      await wait(100);
      job = (await call('GET', `/v1/admin/server-ops/${jobId}`)).body as ServerOpJob;
    }
    expect(job.state, JSON.stringify(job)).toBe('done');
    expect(job.errors).toEqual([]);
    expect(job.counts).toMatchObject({ roleClashes: 1, guildClashes: 1, rolesRenamed: 1, guildsRenamed: 1 });
    // Đang không còn việc: gộp lại S2 (đã merged) bị chặn.
    expect((await call('POST', '/v1/admin/servers/merge', { fromId: 's2', intoId: 's1', confirm: 's2', waitMs: 0 })).status).toBe(409);
    const audit = await sql("SELECT action, server_id FROM admin_audit WHERE action LIKE 'server_merge%' ORDER BY id");
    expect(audit).toEqual([{ action: 'server_merge', server_id: 's2' }, { action: 'server_merge_done', server_id: 's2' }]);
  });

  it('sổ máy chủ: S2 merged trỏ cụm S1, S1 mở lại; danh sách bỏ S2, nhân vật S2 vẫn hiện', async () => {
    const rows = await sql('SELECT id, status, world_id, merged_into FROM servers WHERE id IN (?1, ?2) ORDER BY id', ['s1', 's2']);
    expect(rows).toEqual([
      { id: 's1', status: 'open', world_id: 's1', merged_into: '' },
      { id: 's2', status: 'merged', world_id: 's1', merged_into: 's1' }
    ]);
    const list = (await call('GET', '/v1/servers')).body as ServersResponse;
    expect(list.servers.map(s => s.id)).not.toContain('s2');
    const mine = (await call('GET', '/v1/roles', undefined, who('a'))).body as RolesResponse;
    expect(mine.roles.map(r => r.serverId).sort()).toEqual(['s1', 's2']);
    expect(await sql("SELECT COUNT(*) AS n FROM roles WHERE world_id = 's2'")).toEqual([{ n: 0 }]);
  });

  it('điểm Tiện Nghi hai bên còn nguyên, xếp hạng vẫn theo bang nên không phải đổi cụm', async () => {
    const rank = (guildOf: string) => sql(`SELECT m.player_id AS id, COALESCE(d.points, 0) AS points FROM guild_players m LEFT JOIN dorm_points d ON d.player_id = m.player_id
      WHERE m.guild_id = (SELECT guild_id FROM guild_players WHERE player_id = ?1) ORDER BY points DESC`, [guildOf]);
    expect(await rank(roles.c2)).toEqual([{ id: roles.c2, points: 70 }]);
    expect(await rank(roles.a1)).toEqual([{ id: roles.b1, points: 40 }, { id: roles.a1, points: 0 }]);
  });

  it('nhân vật S2 trùng tên thành Tên.S2, có lượt đổi tên miễn phí và thư', async () => {
    const row = (await sql('SELECT name, name_key, world_id FROM roles WHERE role_id = ?1', [roles.a2]))[0];
    expect(row).toEqual({ name: 'trieuvan.S2', name_key: roleNameKey('trieuvan.S2'), world_id: 's1' });
    const s = await peek(roles.a2);
    expect(s.profile.name).toBe('trieuvan.S2');
    expect(s.story.seen).toContain(`merge:${jobId}`);
    expect(s.mail.inbox.some(m => m.title === 'Đổi tên sau khi gộp máy chủ')).toBe(true);
    // Nhân vật S1 giữ tên.
    expect((await peek(roles.a1)).profile.name).toBe('TrieuVan');
  });

  it('bang S2 thành Tên.S2, bang trưởng có thư và đổi tên miễn phí một lần', async () => {
    const g = await sql("SELECT id, name, world_id FROM guilds ORDER BY name");
    expect(g.map(x => [x.name, x.world_id])).toEqual([['Long Mon', 's1'], ['long mon.S2', 's1']]);
    const me = (await call('GET', '/v1/guild', undefined, who('c', roles.c2))).body as GuildMeResponse;
    expect(me.guild?.name).toBe('long mon.S2');
    expect((me.guild as { renameFree?: boolean } | null)?.renameFree).toBe(true);
    const c2 = await peek(roles.c2);
    expect(c2.guild.name).toBe('long mon.S2');
    expect(c2.mail.inbox.some(m => m.title === 'Bang đổi tên sau khi gộp máy chủ')).toBe(true);
    // Bang S1 không có lượt miễn phí; thành viên không phải bang trưởng bị chặn.
    expect((await call('POST', '/v1/guild/rename', { name: 'Thanh Long' }, who('b', roles.b1))).status).toBe(403);
    expect((await call('POST', '/v1/guild/rename', { name: 'Thanh Long' }, who('a', roles.a1))).status).toBe(409);
    // Tên trùng bang khác trong cụm thì 409, tên hỏng thì 400, tên mới thì được một lần.
    expect((await call('POST', '/v1/guild/rename', { name: 'LONG MON' }, who('c', roles.c2))).status).toBe(409);
    expect((await call('POST', '/v1/guild/rename', { name: 'Long.Mon' }, who('c', roles.c2))).status).toBe(400);
    const done = await call('POST', '/v1/guild/rename', { name: 'Phuong Hoang' }, who('c', roles.c2));
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toEqual({ ok: true, name: 'Phuong Hoang' });
    expect((await call('POST', '/v1/guild/rename', { name: 'Bach Ho' }, who('c', roles.c2))).status).toBe(409);
    const after = (await call('GET', '/v1/guild', undefined, who('c', roles.c2))).body as GuildMeResponse;
    expect(after.guild?.name).toBe('Phuong Hoang');
    expect((after.guild as { renameFree?: boolean } | null)?.renameFree).toBeUndefined();
    expect((await sql('SELECT name FROM guilds WHERE leader_id = ?1', [roles.c2]))[0].name).toBe('Phuong Hoang');
  });

  it('bảng xếp hạng S1 có người hai cụm (tên đã đổi), bảng S2 đã xóa', async () => {
    const top = await boardTop(tower('s1'));
    expect(top.map(e => [e.playerId, e.name, e.score])).toEqual([
      [roles.c2, 'DieuThuyen', 60], [roles.a1, 'TrieuVan', 50], [roles.a2, 'trieuvan.S2', 40], [roles.b1, 'LuBo', 30]
    ]);
    expect((await boardTop(gate('s1'))).map(e => e.playerId)).toEqual([roles.c2]);
    for (const n of [tower('s2'), gate('s2')]) {
      const p = await probe('BOARD', n);
      expect(p.keys + p.rows).toBe(0);
      expect(p.alarm).toBe(false);
    }
  });

  it('bậc thang S1 có người hai cụm, ghế liền mạch, xếp xen theo hạng cũ', async () => {
    const info = await ladder('s1', 'info');
    expect(info.seats).toBe(ladderBefore.s1 + ladderBefore.s2Players);
    expect(await ladder('s1', 'check')).toEqual([]);
    const rank = async (id: string) => (await ladder('s1', 'board', id, 0, 0)).me.rank as number;
    // lx2a ở ghế 5 của S2 đứng sau ghế 5 của S1.
    expect(await rank('lx2a')).toBe(6);
    expect(await rank('lx1')).toBeGreaterThan(1000);
    expect(await rank('lx2b')).toBeGreaterThan(await rank('lx1'));
    const p = await probe('LADDER', 's2/main');
    expect(p.keys + p.rows).toBe(0);
  });

  it('Boss Sự Kiện: cùng lượt cộng máu vào cụm đích, lượt riêng đổi cụm', async () => {
    const rows = await sql('SELECT world_id, event_id, hp_max, hp_lost, fighters FROM event_boss ORDER BY event_id');
    expect(rows).toEqual([
      { world_id: 's1', event_id: 'noel', hp_max: 300, hp_lost: 30, fighters: 1 },
      { world_id: 's1', event_id: 'tet', hp_max: 1500, hp_lost: 150, fighters: 3 }
    ]);
    expect(await sql("SELECT world_id FROM event_boss_hits")).toEqual([{ world_id: 's1' }]);
  });

  it('DO cụm S2 không còn trong sổ, D1 không còn dòng cụm S2 trừ lịch sử hạng kỳ đã chốt', async () => {
    expect(await sql("SELECT ns, name FROM world_objects WHERE world_id = 's2'")).toEqual([]);
    expect(await sql("SELECT COUNT(*) AS n FROM world_objects WHERE ns = 'GUILD' AND world_id = 's1'")).toEqual([{ n: 2 }]);
    for (const t of ['guilds', 'guild_players']) {
      expect(await sql(`SELECT COUNT(*) AS n FROM ${t} WHERE world_id = 's2'`)).toEqual([{ n: 0 }]);
    }
    // Kỳ đang chạy đã chép sang S1 nên bỏ; kỳ đã chốt giữ làm lịch sử dưới cụm cũ.
    expect(await sql("SELECT board, period FROM board_periods WHERE world_id = 's2'")).toEqual([{ board: 'gate', period: '1' }]);
    expect(await sql("SELECT player_id FROM board_snapshots WHERE world_id = 's2'")).toEqual([{ player_id: 'r_lichsu' }]);
  });

  it('người S2 vẫn gọi /v1/state được, hook đẩy vào cụm S1', async () => {
    await call('POST', `/test/forget-actor?id=${roles.e2}`);
    const st = await call('GET', '/v1/state', undefined, who('e', roles.e2));
    expect(st.status).toBe(200);
    // Mở Đấu trường: hook arena đưa hồ sơ lên bậc thang của cụm hiện tại (S1), không dựng lại bậc thang S2.
    await ok('e', roles.e2, { kind: 'dev_set_cleared', stage: 80 } as Command);
    expect((await ladder('s1', 'board', roles.e2, 0, 0)).me.rank).toBeGreaterThan(1000);
    const p = await probe('LADDER', 's2/main');
    expect(p.keys + p.rows).toBe(0);
  });
});
