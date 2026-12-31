// Nhiều máy chủ trong workerd thật qua createTestHarness, D1 đủ migration (0020_servers chèn Alpha):
// danh sách máy chủ (bỏ closed, hidden; soon tới giờ thành open), một tài khoản có nhân vật ở Alpha (nhân vật cũ, không X-Role) và
// S1, nhân vật thứ hai bỏ tutorial khi nhân vật đầu đã xong; máy chủ đầy thì 409, hai người tạo cùng lúc không vượt sức chứa;
// X-Role của người khác thì 403; không X-Role vẫn chơi bằng nhân vật cũ; máy chủ bảo trì chặn 403 role_blocked; tên trùng trong
// cụm bị từ chối, khác cụm thì được; roles đồng bộ tên; hai người đặt cùng một tên cùng lúc thì một người được, người kia nhận
// NAME_TAKEN_ERROR và đặt tên khác; lệnh đổi tên bị core từ chối thì nhả tên đã giữ.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { NAME_TAKEN_ERROR, roleNameKey, START_NAME_SEEN, stateHash } from '@nxt/core';
import type { CmdResponse, Command, CreateRoleResponse, PlayerState, RolesResponse, ServersResponse, StateResponse } from '@nxt/core';
import { newRoleId } from '../src/servers/routes';
import { effectiveStatus } from '../src/servers/registry';
import { nameOfCmd } from '../src/objects/hooks/role';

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
const createRole = (user: string, serverId: string) => call('POST', '/v1/roles', { serverId }, who(user));
const peek = async (id: string) => (await call('GET', `/test/peek?id=${encodeURIComponent(id)}`)).body as PlayerState;

async function cmd(user: string, role: string | undefined, c: Command): Promise<CmdResponse> {
  const st = await call('GET', '/v1/state', undefined, who(user, role));
  expect(st.status).toBe(200);
  const s = (st.body as StateResponse).state;
  const r = await call('POST', '/v1/cmd', { cmdId: `${c.kind}-${Math.random().toString(36).slice(2)}`, cmd: c, baseHash: stateHash(s) }, who(user, role));
  return r.body as CmdResponse;
}

async function addServer(id: string, opts: { capacity?: number; status?: string; openAt?: number; world?: string } = {}): Promise<void> {
  await sql(
    `INSERT OR REPLACE INTO servers (id, name, world_id, status, capacity, role_count, open_at, recommended, perks_json, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6, 0, '{}', ?7, ?7)`,
    [id, id.toUpperCase(), opts.world ?? id, opts.status ?? 'open', opts.capacity ?? 5000, opts.openAt ?? 0, Date.now()]
  );
}

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-servers-test',
        main: './test/servers-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', TRUST_CLIENT_FLAGS: '1', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'SeasonLeaderboard', 'ArenaLadder'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-servers-test', database_id: 'nxt-servers-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-servers-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  await addServer('s1', { capacity: 3 });
  await addServer('s2', { capacity: 1 });
  await addServer('s7', { status: 'soon', openAt: Date.now() - 60_000 });
  await addServer('s8', { status: 'closed' });
  await addServer('s9', { status: 'hidden' });
  await addServer('s6', { status: 'soon', openAt: Date.now() + 86_400_000 });
}, 60_000);

afterAll(async () => { await server?.close(); });

describe('phần thuần', () => {
  it('roleId mới chỉ gồm chữ, số, gạch dưới', () => {
    for (let i = 0; i < 20; i++) expect(newRoleId()).toMatch(/^r_[A-Za-z0-9]{16}$/);
  });
  it('soon tới open_at thì là open', () => {
    expect(effectiveStatus({ status: 'soon', openAt: 1000 }, 999)).toBe('soon');
    expect(effectiveStatus({ status: 'soon', openAt: 1000 }, 1000)).toBe('open');
    expect(effectiveStatus({ status: 'full', openAt: 1000 }, 5000)).toBe('full');
  });
  it('hook chỉ tra tên của name_start và set_profile có name', () => {
    expect(nameOfCmd({ kind: 'name_start', name: 'A' })).toBe('A');
    expect(nameOfCmd({ kind: 'set_profile', avatar: 'x' } as { kind: string })).toBeUndefined();
    expect(nameOfCmd({ kind: 'claim_idle' })).toBeUndefined();
  });
});

describe('máy chủ và nhân vật', () => {
  it('GET /v1/servers bỏ closed và hidden, soon tới giờ thành open', async () => {
    const r = await call('GET', '/v1/servers');
    expect(r.status).toBe(200);
    const body = r.body as ServersResponse;
    const ids = body.servers.map(s => s.id);
    expect(ids).toEqual(expect.arrayContaining(['alpha', 's1', 's2', 's7', 's6']));
    expect(ids).not.toContain('s8');
    expect(ids).not.toContain('s9');
    expect(body.servers.find(s => s.id === 's7')?.status).toBe('open');
    expect(body.servers.find(s => s.id === 's6')?.status).toBe('soon');
    expect(body.servers.find(s => s.id === 'alpha')?.beta).toBe(true);
    expect(body.recommended).toBe('alpha');
    // UR mở theo tuổi máy chủ: Alpha không khóa, máy chủ mới khóa urOpenWeeks tuần từ lúc mở.
    expect(body.servers.find(s => s.id === 'alpha')!.urOpenAt!).toBeLessThanOrEqual(body.serverNow);
    expect(body.servers.find(s => s.id === 's1')!.urOpenAt!).toBeGreaterThan(body.serverNow + 7 * 86_400_000);
  });

  it('không X-Role: nhân vật cũ ở Alpha, tạo dòng roles cho tài khoản cũ', async () => {
    const st = await call('GET', '/v1/state', undefined, who('a'));
    expect(st.status).toBe(200);
    const rows = await sql('SELECT role_id, server_id, world_id FROM roles WHERE user_id = ?1', ['dev_a']);
    expect(rows).toEqual([{ role_id: 'dev_a', server_id: 'alpha', world_id: '' }]);
    // /v1/roles của tài khoản mới không tự tạo nhân vật Alpha.
    const roles = await call('GET', '/v1/roles', undefined, who('fresh'));
    expect(roles.status).toBe(200);
    expect((roles.body as RolesResponse).roles).toEqual([]);
    expect(await sql('SELECT role_id FROM roles WHERE user_id = ?1', ['dev_fresh'])).toEqual([]);
  });

  it('một tài khoản có nhân vật ở Alpha và S1, nhân vật hai bỏ tutorial khi nhân vật đầu đã xong', async () => {
    expect((await createRole('a', 'alpha')).status).toBe(409);
    // Nhân vật Alpha của a đã xong tutorial (hook role đồng bộ tutorial_done; ở đây ghi thẳng).
    await sql('UPDATE roles SET tutorial_done = 1 WHERE role_id = ?1', ['dev_a']);
    const r = await createRole('a', 's1');
    expect(r.status).toBe(200);
    const body = r.body as CreateRoleResponse;
    expect(body.skipTutorial).toBe(true);
    expect(body.role.serverId).toBe('s1');
    expect(body.role.roleId).toMatch(/^r_/);
    const row = (await sql('SELECT user_id, world_id, tutorial_done FROM roles WHERE role_id = ?1', [body.role.roleId]))[0];
    expect(row).toEqual({ user_id: 'dev_a', world_id: 's1', tutorial_done: 1 });
    const s = await peek(body.role.roleId);
    expect(s.story.tutorialDone).toBe(true);
    expect(s.story.seen).toContain('role:init');
    // Vào bằng X-Role.
    const st = await call('GET', '/v1/state', undefined, who('a', body.role.roleId));
    expect(st.status).toBe(200);
    const list = (await call('GET', '/v1/roles', undefined, who('a'))).body as RolesResponse;
    expect(list.roles.map(x => x.serverId).sort()).toEqual(['alpha', 's1']);
    expect(list.roles.find(x => x.serverId === 's1')?.serverName).toBe('S1');
    expect((await createRole('a', 's1')).status).toBe(409);
  });

  it('nhân vật đầu chưa xong tutorial thì không bỏ', async () => {
    const r = await createRole('b', 's1');
    expect(r.status).toBe(200);
    expect((r.body as CreateRoleResponse).skipTutorial).toBe(false);
    expect((await peek((r.body as CreateRoleResponse).role.roleId)).story.tutorialDone).toBe(false);
  });

  it('máy chủ đầy thì 409 server_full, chưa mở hay đóng thì 403, lạ thì 404', async () => {
    expect((await createRole('c', 's1')).status).toBe(200);
    const full = await createRole('d', 's1');
    expect(full.status).toBe(409);
    expect(full.body.code).toBe('server_full');
    expect((await sql('SELECT role_count FROM servers WHERE id = ?1', ['s1']))[0].role_count).toBe(3);
    const soon = await createRole('d', 's6');
    expect(soon.status).toBe(403);
    expect(soon.body.code).toBe('server_closed');
    expect((await createRole('d', 's8')).status).toBe(404);
    expect((await createRole('d', 'nope')).status).toBe(404);
    // soon đã tới giờ thì tạo được, D1 đổi luôn thành open.
    expect((await createRole('d', 's7')).status).toBe(200);
    expect((await sql('SELECT status FROM servers WHERE id = ?1', ['s7']))[0].status).toBe('open');
  });

  it('hai người tạo cùng lúc không vượt sức chứa', async () => {
    const res = await Promise.all(['p1', 'p2', 'p3', 'p4'].map(u => createRole(u, 's2')));
    expect(res.filter(r => r.status === 200)).toHaveLength(1);
    expect(res.filter(r => r.status === 409 && r.body.code === 'server_full')).toHaveLength(3);
    expect((await sql('SELECT role_count FROM servers WHERE id = ?1', ['s2']))[0].role_count).toBe(1);
    expect((await sql('SELECT COUNT(*) AS n FROM roles WHERE server_id = ?1', ['s2']))[0].n).toBe(1);
  });

  it('X-Role của người khác hay lạ thì 403 role_invalid; máy chủ bảo trì thì 403 role_blocked', async () => {
    const aS1 = (await sql('SELECT role_id FROM roles WHERE user_id = ?1 AND server_id = ?2', ['dev_a', 's1']))[0].role_id as string;
    const other = await call('GET', '/v1/state', undefined, who('b', aS1));
    expect(other.status).toBe(403);
    expect(other.body.code).toBe('role_invalid');
    expect((await call('GET', '/v1/state', undefined, who('b', 'r_khongco'))).body.code).toBe('role_invalid');
    expect((await call('GET', '/v1/state', undefined, who('b', 'dev_a'))).body.code).toBe('role_invalid');

    await sql("UPDATE servers SET status = 'maintenance' WHERE id = 's1'");
    const blocked = await call('GET', '/v1/state', undefined, who('a', aS1));
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('role_blocked');
    expect(blocked.body.status).toBe('maintenance');
    // Nhân vật cũ ở Alpha vẫn chơi được.
    expect((await call('GET', '/v1/state', undefined, who('a'))).status).toBe(200);
    await sql("UPDATE servers SET status = 'open' WHERE id = 's1'");
    expect((await call('GET', '/v1/state', undefined, who('a', aS1))).status).toBe(200);
  });

  it('máy chủ ẩn chỉ hiện với người đã có nhân vật ở đó', async () => {
    await sql(
      `INSERT INTO roles (role_id, user_id, server_id, world_id, created_at) VALUES ('r_hiddenrole', 'dev_h', 's9', 's9', 0)`
    );
    const seen = ((await call('GET', '/v1/servers', undefined, who('h'))).body as ServersResponse).servers.map(s => s.id);
    expect(seen).toContain('s9');
    const notSeen = ((await call('GET', '/v1/servers', undefined, who('a'))).body as ServersResponse).servers.map(s => s.id);
    expect(notSeen).not.toContain('s9');
  });

  it('tên trùng trong cụm bị từ chối, khác cụm thì được; roles đồng bộ tên', async () => {
    const name = 'TrieuVan';
    const first = await cmd('a', undefined, { kind: 'name_start', name });
    expect(first.ok).toBe(true);
    const row = (await sql('SELECT name, name_key FROM roles WHERE role_id = ?1', ['dev_a']))[0];
    expect(row).toEqual({ name, name_key: roleNameKey(name) });

    // Người khác ở Alpha (cùng cụm ''), khác hoa thường vẫn trùng.
    const dup = await cmd('f', undefined, { kind: 'name_start', name: 'trieuvan' });
    expect(dup.ok).toBe(false);
    const hook = (await call('POST', `/test/name?world=&id=dev_f&name=TRIEUVAN`)).body;
    expect(hook.ext).toEqual({ nameTaken: true });
    expect((await call('GET', `/v1/roles/name?name=${encodeURIComponent('trieu van')}`, undefined, who('f'))).body.available).toBe(true);
    expect((await call('GET', '/v1/roles/name?name=TRIEUVAN', undefined, who('f'))).body.available).toBe(false);

    // Cụm s1: tên còn trống.
    const aS1 = (await sql('SELECT role_id FROM roles WHERE user_id = ?1 AND server_id = ?2', ['dev_a', 's1']))[0].role_id as string;
    expect((await call('GET', '/v1/roles/name?name=TrieuVan', undefined, who('a', aS1))).body.available).toBe(true);
    const other = await cmd('a', aS1, { kind: 'name_start', name });
    expect(other.ok).toBe(true);
    expect((await sql('SELECT name_key FROM roles WHERE role_id = ?1', [aS1]))[0].name_key).toBe(roleNameKey(name));
    // Giờ người khác ở s1 không lấy được.
    const bS1 = (await sql('SELECT role_id FROM roles WHERE user_id = ?1 AND server_id = ?2', ['dev_b', 's1']))[0].role_id as string;
    expect((await call('GET', '/v1/roles/name?name=trieuvan', undefined, who('b', bS1))).body.available).toBe(false);
    expect((await cmd('b', bS1, { kind: 'name_start', name: 'TRIEUVAN' })).ok).toBe(false);
  });

  it('chạy đua tên: người kiểm sau khi người kia đã giữ tên (chưa xong lệnh) bị báo trùng, lệnh của người giữ vẫn qua', async () => {
    for (const u of ['race3', 'race4']) expect((await call('GET', '/v1/state', undefined, who(u))).status).toBe(200);
    const name = 'Võ Tòng Đua';
    // Hai lệnh cùng lúc: prepare của race3 chạy trước (giữ tên ở D1), prepare của race4 chạy trước khi lệnh race3 xong.
    expect((await call('POST', `/test/name?world=&id=dev_race3&name=${encodeURIComponent(name)}`)).body.ext).toBeNull();
    expect((await call('POST', `/test/name?world=&id=dev_race4&name=${encodeURIComponent(name)}`)).body.ext).toEqual({ nameTaken: true });
    const lost = await cmd('race4', undefined, { kind: 'name_start', name });
    expect(!lost.ok && lost.error).toContain(NAME_TAKEN_ERROR);
    expect((await cmd('race3', undefined, { kind: 'name_start', name })).ok).toBe(true);
    expect(await sql('SELECT role_id FROM roles WHERE world_id = ?1 AND name_key = ?2', ['', roleNameKey(name)])).toEqual([{ role_id: 'dev_race3' }]);
    expect((await peek('dev_race4')).story.seen).not.toContain(START_NAME_SEEN);
  });

  it('hai người đặt cùng một tên cùng lúc trong một cụm: một người được, người kia nhận lời báo rõ và chọn tên khác', async () => {
    const users = ['race1', 'race2'];
    for (const u of users) expect((await call('GET', '/v1/state', undefined, who(u))).status).toBe(200);
    const name = 'Lý Quỳ Đua Tên';
    const res = await Promise.all(users.map(u => cmd(u, undefined, { kind: 'name_start', name })));
    expect(res.filter(r => r.ok)).toHaveLength(1);
    const lost = res.find(r => !r.ok)!;
    expect(!lost.ok && lost.error).toContain(NAME_TAKEN_ERROR);
    // Không có hai nhân vật cùng tên trong cụm: chỉ một dòng roles giữ tên, người thua chưa có tên (màn Xưng danh hiện lại).
    const rows = await sql('SELECT role_id, name FROM roles WHERE world_id = ?1 AND name_key = ?2', ['', roleNameKey(name)]);
    expect(rows).toHaveLength(1);
    const winner = rows[0].role_id as string;
    const loser = users.find(u => `dev_${u}` !== winner)!;
    expect(users.map(u => `dev_${u}`)).toContain(winner);
    expect((await peek(winner)).profile.name).toBe(name);
    const ls = await peek(`dev_${loser}`);
    expect(ls.story.seen).not.toContain(START_NAME_SEEN);
    expect(ls.profile.name).not.toBe(name);
    // Người thua chọn tên khác thì được.
    expect((await cmd(loser, undefined, { kind: 'name_start', name: 'Lý Quỳ Về Nhì' })).ok).toBe(true);
    expect((await sql('SELECT name FROM roles WHERE role_id = ?1', [`dev_${loser}`]))[0].name).toBe('Lý Quỳ Về Nhì');
  });

  it('lệnh đổi tên đã giữ tên mà core từ chối thì nhả tên, dòng roles về tên cũ', async () => {
    // dev_a đã đặt TrieuVan ở Alpha; name_start lần hai bị core từ chối (đã đặt tên rồi) sau khi hook giữ tên mới.
    const r = await cmd('a', undefined, { kind: 'name_start', name: 'Bao Cong' });
    expect(r.ok).toBe(false);
    expect((await sql('SELECT name, name_key FROM roles WHERE role_id = ?1', ['dev_a']))[0]).toEqual({ name: 'TrieuVan', name_key: roleNameKey('TrieuVan') });
    expect((await call('GET', '/v1/roles/name?name=Bao%20Cong', undefined, who('race1'))).body.available).toBe(true);
  });
});

describe('Alpha đã đóng', () => {
  it('tài khoản vẫn xem và tạo nhân vật ở máy chủ khác; không gửi X-Role thì không tạo lại nhân vật Alpha', async () => {
    await addServer('s3');
    await sql("UPDATE servers SET status = 'closed' WHERE id = 'alpha'");
    try {
      const list = await call('GET', '/v1/roles', undefined, who('zz'));
      expect(list.status).toBe(200);
      const made = await createRole('zz', 's3');
      expect(made.status).toBe(200);
      const st = await call('GET', '/v1/state', undefined, who('zz'));
      expect(st.status).toBe(403);
      expect((await sql("SELECT COUNT(*) AS n FROM roles WHERE user_id = 'dev_zz' AND server_id = 'alpha'"))[0].n).toBe(0);
      const role = (made.body as CreateRoleResponse).role.roleId;
      const mine = await call('GET', '/v1/state', undefined, who('zz', role));
      expect(mine.status, JSON.stringify(mine.body).slice(0, 200)).toBe(200);
    } finally {
      await sql("UPDATE servers SET status = 'open' WHERE id = 'alpha'");
    }
  });
});
