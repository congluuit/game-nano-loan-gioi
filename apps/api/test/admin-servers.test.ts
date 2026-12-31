// Trang admin Máy chủ trong workerd thật: mở máy chủ (cụm mới = id, sức chứa mặc định,
// hẹn giờ là soon, Gợi ý chỉ một), 409 id trùng, kiểm thân, sửa (tên, sức chứa, trạng thái, giờ mở, đặc quyền), máy chủ
// khóa, KV servers cập nhật sau mỗi lần ghi, admin_audit có server_id và lọc được bằng server=, số liệu hoạt động và người nạp,
// bộ lọc server= của danh sách người chơi.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { AdminAuditRow, AdminPlayerRow, AdminServerRow, AdminServersResponse } from '@nxt/core';
import { onlineServers } from '@nxt/data';
import { TOKEN, client } from './admin-harness';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = 'nxt-admin-servers-test';
const DAY = 86_400_000;

let server: TestHarness;
let api: ReturnType<typeof client>;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: NAME,
        main: './test/admin-servers-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', ADMIN_DEV_TOKEN: TOKEN, ADMIN_ORIGINS: 'http://localhost:5300', ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' },
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }],
        d1_databases: [{ binding: 'DB', database_name: NAME, database_id: NAME, migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: `${NAME}-kv` }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  api = client(server);
}, 90_000);

afterAll(async () => { await server?.close(); });

const list = async () => ((await api.admin('GET', '/servers')).body as AdminServersResponse).servers;
const kvServers = async () => (JSON.parse((await api.call('GET', '/test/kv?key=servers')).body.value ?? '{"servers":[]}') as { at: number; servers: Array<{ id: string; status: string; recommended: boolean; capacity: number; name: string }> }).servers;
const auditRows = async (q = '') => ((await api.admin('GET', `/audit${q}`)).body.rows as AdminAuditRow[]);

describe('danh sách máy chủ', () => {
  it('Alpha có sẵn từ migration 0020, kèm hoạt động 24 giờ, 7 ngày và người nạp', async () => {
    const now = Date.now();
    await api.sql(`INSERT INTO roles (role_id, user_id, server_id, world_id, name, name_key, created_at, last_seen_at) VALUES
      ('ra1', 'ua1', 'alpha', '', 'A1', 'a1', ?1, ?2), ('ra2', 'ua2', 'alpha', '', 'A2', 'a2', ?1, ?3), ('ra3', 'ua3', 'alpha', '', 'A3', 'a3', ?1, ?4)`,
    [now - 30 * DAY, now - 3600_000, now - 3 * DAY, now - 20 * DAY]);
    await api.sql(`INSERT INTO purchases (tx_id, player_id, product, source, amount_vnd, at, status, created_at, updated_at) VALUES
      ('rc:1', 'ra1', 'kc_100', 'revenuecat', 20000, ?1, 'granted', ?1, ?1), ('rc:2', 'ra1', 'kc_100', 'revenuecat', 20000, ?1, 'granted', ?1, ?1),
      ('admin:re1:rc:9', 'ra2', 'kc_100', 'admin', 0, ?1, 'granted', ?1, ?1), ('rc:3', 'ra3', 'kc_100', 'revenuecat', 20000, ?1, 'failed', ?1, ?1)`, [now]);
    const alpha = (await list()).find(s => s.id === 'alpha')!;
    expect(alpha).toMatchObject({ name: 'Alpha Test', worldId: '', status: 'open', capacity: 1000, recommended: true, active1d: 1, active7d: 2, payers: 1 });
    expect(alpha.perks.beta).toBe(true);
    expect(alpha.perks.welcome?.length).toBe(4);
  });
});

describe('mở máy chủ', () => {
  it('mở s1 ngay: cụm s1, sức chứa mặc định, Gợi ý chuyển từ Alpha, KV và nhật ký có server_id', async () => {
    const before = Date.now();
    const r = await api.admin('POST', '/servers', { id: 's1', name: 'S1 Thiên Hạ', recommended: true, perks: { welcome: [{ item: 'vang', qty: 5000 }] } });
    expect(r.status).toBe(200);
    const row = r.body as AdminServerRow;
    expect(row).toMatchObject({ id: 's1', worldId: 's1', status: 'open', capacity: onlineServers.defaultCapacity, roleCount: 0, recommended: true, mergedInto: '' });
    expect(row.openAt).toBeGreaterThanOrEqual(before);
    expect(row.perks).toEqual({ welcome: [{ item: 'vang', qty: 5000 }] });
    const all = await list();
    expect(all.map(s => s.id)).toEqual(['alpha', 's1']);
    expect(all.filter(s => s.recommended).map(s => s.id)).toEqual(['s1']);
    const kv = await kvServers();
    expect(kv.map(s => s.id).sort()).toEqual(['alpha', 's1']);
    expect(kv.find(s => s.id === 'alpha')!.recommended).toBe(false);
    const rows = await auditRows('?server=s1');
    expect(rows.map(x => x.action)).toEqual(['server_open']);
    expect(rows[0]).toMatchObject({ target: 's1', serverId: 's1', actor: 'dev' });
    expect((await api.sql("SELECT server_id FROM admin_audit WHERE action = 'server_open'"))[0].server_id).toBe('s1');
  });

  it('id trùng 409, id sai khuôn, tên trống, vật phẩm lạ, số lượng âm thì 400', async () => {
    expect((await api.admin('POST', '/servers', { id: 's1', name: 'Lại S1' })).status).toBe(409);
    expect((await api.admin('POST', '/servers', { id: 'alpha', name: 'Lại Alpha' })).status).toBe(409);
    expect((await api.admin('POST', '/servers', { id: 'S 2', name: 'Sai' })).status).toBe(400);
    expect((await api.admin('POST', '/servers', { id: 's2', name: '' })).status).toBe(400);
    expect((await api.admin('POST', '/servers', { id: 's2', name: 'S2', capacity: 0 })).status).toBe(400);
    expect((await api.admin('POST', '/servers', { id: 's2', name: 'S2', perks: { welcome: [{ item: 'khong_co', qty: 1 }] } })).status).toBe(400);
    expect((await api.admin('POST', '/servers', { id: 's2', name: 'S2', perks: { welcome: [{ item: 'vang', qty: -5 }] } })).status).toBe(400);
    expect((await api.admin('POST', '/servers', { id: 's2', name: 'S2', perks: { beta: 'có' } })).status).toBe(400);
    expect((await list()).map(s => s.id)).toEqual(['alpha', 's1']);
  });

  it('hẹn giờ mở là soon; đặt open thì mở ngay', async () => {
    const at = Date.now() + 2 * DAY;
    const r = await api.admin('POST', '/servers', { id: 's2', name: 'S2', capacity: 300, openAt: at, perks: { beta: true } });
    expect(r.body).toMatchObject({ id: 's2', status: 'soon', openAt: at, capacity: 300, recommended: false, perks: { beta: true } });
    expect((await kvServers()).find(s => s.id === 's2')!.status).toBe('soon');
    const o = await api.admin('PATCH', '/servers/s2', { status: 'open' });
    expect(o.status).toBe(200);
    expect(o.body.status).toBe('open');
    expect(o.body.openAt).toBeLessThanOrEqual(Date.now());
  });
});

describe('sửa máy chủ', () => {
  it('đổi tên, sức chứa, bảo trì, đặc quyền; KV và nhật ký server_update có server_id', async () => {
    const r = await api.admin('PATCH', '/servers/s1', { name: 'S1 Mới', capacity: 10, status: 'maintenance', perks: { beta: true } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: 'S1 Mới', capacity: 10, status: 'maintenance', perks: { beta: true } });
    expect((await kvServers()).find(s => s.id === 's1')).toMatchObject({ name: 'S1 Mới', capacity: 10, status: 'maintenance' });
    const up = (await auditRows('?server=s1&action=server_update'))[0]!;
    expect(up.serverId).toBe('s1');
    expect(JSON.parse(up.detail)).toMatchObject({ capacity: { from: onlineServers.defaultCapacity, to: 10 }, status: { from: 'open', to: 'maintenance' } });
    // POST cùng đường cũng nhận (trang admin gọi POST).
    expect((await api.admin('POST', '/servers/s1', { status: 'open' })).body.status).toBe('open');
  });

  it('Gợi ý: đặt cho alpha thì bỏ ở s1; hẹn giờ tương lai cho máy chủ đang mở thành soon', async () => {
    await api.admin('PATCH', '/servers/alpha', { recommended: true });
    expect((await list()).filter(s => s.recommended).map(s => s.id)).toEqual(['alpha']);
    const at = Date.now() + DAY;
    expect((await api.admin('PATCH', '/servers/s2', { openAt: at })).body).toMatchObject({ status: 'soon', openAt: at });
    expect((await api.admin('PATCH', '/servers/s2', { openAt: 0 })).body.status).toBe('open');
  });

  it('trạng thái ngoài open, full, maintenance, hidden thì 400; máy chủ lạ 404; máy chủ đã gộp không đổi được ở đây', async () => {
    expect((await api.admin('PATCH', '/servers/s1', { status: 'merged' })).status).toBe(400);
    expect((await api.admin('PATCH', '/servers/s1', { status: 'soon' })).status).toBe(400);
    expect((await api.admin('PATCH', '/servers/khongco', { name: 'X' })).status).toBe(404);
    await api.sql("UPDATE servers SET status = 'merged', merged_into = 's1' WHERE id = 's2'");
    expect((await api.admin('PATCH', '/servers/s2', { name: 'X' })).status).toBe(409);
  });

  it('không đổi gì thì không ghi nhật ký', async () => {
    const n = (await auditRows('?server=alpha')).length;
    expect((await api.admin('PATCH', '/servers/alpha', { name: 'Alpha Test' })).status).toBe(200);
    expect((await auditRows('?server=alpha')).length).toBe(n);
  });
});

describe('bộ lọc server=', () => {
  it('người chơi: chỉ nhân vật của máy chủ chọn, nhân vật thứ hai của tài khoản tra được chi tiết', async () => {
    await api.addUser('u_hai', { name: 'Hai', email: 'hai@nxt.vn', guest: false });
    await api.sql(`INSERT INTO roles (role_id, user_id, server_id, world_id, name, name_key, created_at, last_seen_at) VALUES
      ('u_hai', 'u_hai', 'alpha', '', 'Hai Alpha', 'hai alpha', 1, 1), ('r_hai_s1', 'u_hai', 's1', 's1', 'Hai S1', 'hai s1', 2, 2)`);
    const s1 = (await api.admin('GET', '/players?server=s1')).body.players as AdminPlayerRow[];
    expect(s1.map(p => p.playerId)).toEqual(['r_hai_s1']);
    expect(s1[0]).toMatchObject({ serverId: 's1', userId: 'u_hai', name: 'Hai S1', isGuest: false });
    const alpha = (await api.admin('GET', '/players?server=alpha&q=hai')).body.players as AdminPlayerRow[];
    expect(alpha.map(p => p.playerId)).toEqual(['u_hai']);
    const d = await api.admin('GET', '/players/r_hai_s1');
    expect(d.status).toBe(200);
    expect(d.body.row).toMatchObject({ playerId: 'r_hai_s1', serverId: 's1', userId: 'u_hai' });
    expect((await api.admin('GET', '/players?server=S%201')).status).toBe(400);
  });

  it('người chơi: không chọn máy chủ thì tìm cả tên nhân vật ở mọi máy chủ, dòng ghi máy chủ', async () => {
    await api.addUser('u_ba', { name: 'Tài khoản Ba', email: 'ba@nxt.vn', guest: false });
    await api.sql(`INSERT INTO roles (role_id, user_id, server_id, world_id, name, name_key, created_at, last_seen_at) VALUES
      ('u_ba', 'u_ba', 'alpha', '', 'Kiếm Khách', 'kiếm khách', 1, 1), ('r_ba_s2', 'u_ba', 's2', 's2', 'Kiếm Thánh', 'kiếm thánh', 2, 2)`);
    const all = (await api.admin('GET', `/players?q=${encodeURIComponent('Kiếm')}`)).body.players as AdminPlayerRow[];
    expect(all.map(p => [p.playerId, p.serverId]).sort()).toEqual([['r_ba_s2', 's2'], ['u_ba', 'alpha']]);
    expect(all.find(p => p.playerId === 'r_ba_s2')).toMatchObject({ name: 'Kiếm Thánh', userId: 'u_ba' });
    // Tìm theo tên tài khoản vẫn ra tài khoản, kèm máy chủ của nhân vật cũ.
    const acc = (await api.admin('GET', `/players?q=${encodeURIComponent('Tài khoản Ba')}`)).body.players as AdminPlayerRow[];
    expect(acc.map(p => [p.playerId, p.serverId])).toEqual([['u_ba', 'alpha']]);
    // Chọn máy chủ thì chỉ nhân vật của máy chủ đó như cũ.
    const s2 = (await api.admin('GET', `/players?server=s2&q=${encodeURIComponent('Kiếm')}`)).body.players as AdminPlayerRow[];
    expect(s2.map(p => p.playerId)).toEqual(['r_ba_s2']);
  });

  it('khóa nhân vật thứ hai là khóa tài khoản sở hữu; nhật ký ghi máy chủ của nhân vật; mở khóa gỡ cả hai mức', async () => {
    const b = await api.admin('POST', '/players/r_hai_s1/ban', { banned: true, reason: 'gian lận' });
    expect(b.status).toBe(200);
    expect(b.body.ban).toMatchObject({ reason: 'gian lận' });
    expect((await api.sql('SELECT player_id FROM player_bans')).map(r => r.player_id)).toEqual(['u_hai']);
    expect(((await api.admin('GET', '/players?server=alpha&q=hai')).body.players as AdminPlayerRow[])[0]!.banned).toBe(true);
    const row = (await auditRows('?server=s1&action=ban'))[0]!;
    expect(row.target).toBe('r_hai_s1');
    expect(JSON.parse(row.detail)).toMatchObject({ account: 'u_hai' });
    const u = await api.admin('POST', '/players/r_hai_s1/ban', { banned: false });
    expect(u.body.ban).toBeNull();
    expect(await api.sql('SELECT player_id FROM player_bans')).toEqual([]);
  });

  it('nhật ký: không server là mọi dòng, có server là dòng của máy chủ đó', async () => {
    const all = await auditRows();
    expect(all.some(r => r.serverId === 's1') && all.some(r => r.serverId === 's2')).toBe(true);
    expect((await auditRows('?server=s2')).every(r => r.serverId === 's2')).toBe(true);
    expect(await auditRows('?server=s9')).toEqual([]);
  });
});
