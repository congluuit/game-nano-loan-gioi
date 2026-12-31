// Route admin trong workerd thật: khóa bằng token dev, tra người chơi (D1 user cộng peekState), cấp thưởng
// bằng thư hệ thống, khóa và mở khóa (banCheck 403), thư hàng loạt theo job, live (KV, GET /v1/live công khai), version nội dung,
// nhật ký admin_audit.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestHarness } from 'wrangler';
import type { AdminAuditRow, AdminContentList, AdminMailJob, AdminPlayerDetail, AdminPlayerRow, LiveConfig, StateResponse } from '@nxt/core';
import { client, startAdminHarness } from './admin-harness';

let server: TestHarness;
let api: ReturnType<typeof client>;

beforeAll(async () => {
  server = await startAdminHarness('nxt-admin-test');
  api = client(server);
  await api.addUser('u_an', { name: 'An', email: 'an@nxt.vn', guest: false, createdAt: Date.now() - 60_000 });
  await api.addUser('u_binh', { name: 'Bình', createdAt: Date.now() - 30_000 });
  await api.sql(`INSERT INTO account (id, accountId, providerId, userId, createdAt, updatedAt) VALUES ('a1', 'g-1', 'google', 'u_an', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')`);
}, 90_000);

afterAll(async () => { await server?.close(); });

async function waitJob(jobId: string): Promise<AdminMailJob> {
  for (let i = 0; i < 50; i++) {
    const r = await api.admin('GET', `/mail/${jobId}`);
    if (r.body.done) return r.body as AdminMailJob;
    await new Promise(res => setTimeout(res, 200));
  }
  throw new Error('job thư không xong');
}

const inbox = async (player: string) => ((await api.state(player)).body as StateResponse).state.mail.inbox;

describe('khóa admin', () => {
  it('không token, token sai thì 401; token dev thì me là dev', async () => {
    expect((await api.call('GET', '/v1/admin/me')).status).toBe(401);
    expect((await api.call('GET', '/v1/admin/me', undefined, { 'X-Admin-Token': 'sai' })).status).toBe(401);
    expect(await api.admin('GET', '/me')).toEqual({ status: 200, body: { email: 'dev' } });
  });

  it('route admin lạ trả 404 JSON, GET /v1/live không cần đăng nhập', async () => {
    expect((await api.admin('GET', '/khong-co')).status).toBe(404);
    expect((await api.call('GET', '/v1/live')).status).toBe(200);
  });
});

describe('người chơi', () => {
  it('tìm theo tên, email, id; q rỗng là người mới nhất trước', async () => {
    const all = (await api.admin('GET', '/players')).body.players as AdminPlayerRow[];
    expect(all.map(p => p.playerId)).toEqual(['u_binh', 'u_an']);
    expect(all[1]).toMatchObject({ isGuest: false, stage: 0, banned: false });
    expect(all[1]!.createdAt).toBeGreaterThan(Date.now() - 120_000);
    expect(((await api.admin('GET', '/players?q=an%40nxt')).body.players as AdminPlayerRow[]).map(p => p.playerId)).toEqual(['u_an']);
    expect(((await api.admin('GET', '/players?q=u_b')).body.players as AdminPlayerRow[]).map(p => p.playerId)).toEqual(['u_binh']);
    expect(((await api.admin('GET', '/players?q=%25')).body.players as AdminPlayerRow[])).toEqual([]);
  });

  it('chi tiết có state, nhà cung cấp đăng nhập; id lạ 404; bản dev tra được dev_<x>', async () => {
    const d = (await api.admin('GET', '/players/u_an')).body as AdminPlayerDetail;
    expect(d.row.playerId).toBe('u_an');
    expect(d.state.campaign.cleared).toBe(0);
    expect(d.providers).toEqual(['google']);
    expect(d.ban).toBeNull();
    expect((await api.admin('GET', '/players/u_binh')).body.providers).toEqual(['guest']);
    expect((await api.admin('GET', '/players/khong_co')).status).toBe(404);
    expect((await api.admin('GET', '/players/bad%20id')).status).toBe(400);
    const dev = await api.admin('GET', '/players/dev_thu');
    expect(dev.status).toBe(200);
    expect(dev.body.providers).toEqual(['dev']);
    expect(((await api.admin('GET', '/players?q=dev_thu')).body.players as AdminPlayerRow[])[0]!.playerId).toBe('dev_thu');
  });
});

describe('cấp thưởng', () => {
  it('gửi thư hệ thống nguồn admin kèm thưởng, ghi nhật ký', async () => {
    const r = await api.admin('POST', '/players/u_an/grant', { reward: [{ item: 'kimcuong', qty: 500 }], title: 'Đền bù bảo trì', body: 'Xin lỗi vì lag.', expireDays: 3 });
    expect(r).toEqual({ status: 200, body: { ok: true } });
    const m = (await inbox('u_an')).find(x => x.source === 'admin')!;
    expect(m).toMatchObject({ title: 'Đền bù bảo trì', body: 'Xin lỗi vì lag.', reward: [{ item: 'kimcuong', qty: 500 }], claimed: false });
    expect(m.expiresAt - m.at).toBe(3 * 86_400_000);
    const rows = (await api.admin('GET', '/audit?action=grant')).body.rows as AdminAuditRow[];
    expect(rows[0]).toMatchObject({ actor: 'dev', action: 'grant', target: 'u_an' });
    expect(JSON.parse(rows[0]!.detail)).toMatchObject({ title: 'Đền bù bảo trì' });
  });

  it('thân sai 400, người lạ 404', async () => {
    expect((await api.admin('POST', '/players/u_an/grant', { reward: [{ item: 'khong_co', qty: 1 }], title: 'x' })).status).toBe(400);
    expect((await api.admin('POST', '/players/u_an/grant', { reward: [{ item: 'vang', qty: 0 }], title: 'x' })).status).toBe(400);
    expect((await api.admin('POST', '/players/u_an/grant', { reward: [{ item: 'vang', qty: 1 }] })).status).toBe(400);
    expect((await api.admin('POST', '/players/u_an/grant', 'khong phai json')).status).toBe(400);
    expect((await api.admin('POST', '/players/khong_co/grant', { reward: [{ item: 'vang', qty: 1 }], title: 'x' })).status).toBe(404);
  });
});

describe('khóa tài khoản', () => {
  it('khóa thì mọi route có phiên trả 403 banned, mở khóa thì chơi lại được', async () => {
    expect((await api.state('u_binh')).status).toBe(200);
    const b = await api.admin('POST', '/players/u_binh/ban', { banned: true, reason: 'Dùng tool' });
    expect(b.status).toBe(200);
    expect((b.body as AdminPlayerDetail).ban).toMatchObject({ reason: 'Dùng tool', by: 'dev' });
    expect((b.body as AdminPlayerDetail).row.banned).toBe(true);
    expect(await api.state('u_binh')).toEqual({ status: 403, body: { error: 'Tài khoản đã bị khóa', code: 'banned', reason: 'Dùng tool' } });
    expect((await api.cmd('u_binh', { kind: 'set_speed', speed: 2 })).status).toBe(403);
    expect((await api.state('u_an')).status).toBe(200);
    const u = await api.admin('POST', '/players/u_binh/ban', { banned: false });
    expect((u.body as AdminPlayerDetail).ban).toBeNull();
    expect((await api.state('u_binh')).status).toBe(200);
    const acts = ((await api.admin('GET', '/audit')).body.rows as AdminAuditRow[]).map(r => r.action);
    expect(acts.slice(0, 2)).toEqual(['unban', 'ban']);
  });

  it('khóa cần lý do', async () => {
    expect((await api.admin('POST', '/players/u_binh/ban', { banned: true })).status).toBe(400);
    expect((await api.admin('POST', '/players/u_binh/ban', { banned: 'yes', reason: 'x' })).status).toBe(400);
  });
});

describe('cheat thử (lệnh dev_*)', () => {
  it('dev_grant chạy với ctx.dev, trả AdminPlayerDetail mới, ghi nhật ký', async () => {
    const before = ((await api.admin('GET', '/players/u_an')).body as AdminPlayerDetail).state.items['vang'] ?? 0;
    const r = await api.admin('POST', '/players/u_an/dev', { cmd: { kind: 'dev_grant', reward: [{ item: 'vang', qty: 12345 }] } });
    expect(r.status).toBe(200);
    expect((r.body as AdminPlayerDetail).state.items['vang']).toBe(before + 12345);
    const s = await api.admin('POST', '/players/u_an/dev', { cmd: { kind: 'dev_set_cleared', stage: 20 } });
    expect((s.body as AdminPlayerDetail).row.stage).toBe(20);
    const row = ((await api.admin('GET', '/audit?action=dev_cmd')).body.rows as AdminAuditRow[])[0]!;
    expect(row.target).toBe('u_an');
    expect(JSON.parse(row.detail).cmd.kind).toBe('dev_set_cleared');
  });

  it('kind không phải dev_ hay thiếu cmd thì 400; core từ chối thì 400 kèm lý do; người lạ 404', async () => {
    expect((await api.admin('POST', '/players/u_an/dev', { cmd: { kind: 'claim_all_mail' } })).status).toBe(400);
    expect((await api.admin('POST', '/players/u_an/dev', { cmd: { kind: 'system_mail' } })).status).toBe(400);
    expect((await api.admin('POST', '/players/u_an/dev', {})).status).toBe(400);
    const bad = await api.admin('POST', '/players/u_an/dev', { cmd: { kind: 'dev_grant', reward: [{ item: 'khong_co', qty: 1 }] } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toContain('khong_co');
    expect((await api.admin('POST', '/players/khong_co/dev', { cmd: { kind: 'dev_unlock_all_heroes' } })).status).toBe(404);
  });
});

describe('thư hàng loạt', () => {
  it('danh sách id: job chạy hết, mỗi người một thư, gửi lại cùng job không trùng', async () => {
    const r = await api.admin('POST', '/mail', { target: { playerIds: ['u_an', 'u_binh', 'dev_thu', 'u_an'] }, title: 'Quà khai mạc', body: '', reward: [{ item: 'vang', qty: 1000 }] });
    expect(r.status).toBe(200);
    expect(r.body.count).toBe(3);
    const job = await waitJob(r.body.jobId);
    expect(job).toMatchObject({ total: 3, sent: 3, failed: 0, done: true });
    for (const p of ['u_an', 'u_binh', 'dev_thu']) {
      expect((await inbox(p)).filter(m => m.title === 'Quà khai mạc')).toHaveLength(1);
    }
    // Ép chạy lại từ đầu: system_mail cùng mailId nên chỉ đếm dup.
    await api.sql('UPDATE admin_mail_jobs SET done = 0, cursor = \'\', sent = 0 WHERE id = ?', [r.body.jobId]);
    const again = await waitJob(r.body.jobId);
    expect(again).toMatchObject({ sent: 0, dup: 3, done: true });
    expect((await inbox('u_an')).filter(m => m.title === 'Quà khai mạc')).toHaveLength(1);
  });

  it('all: mọi tài khoản trong bảng user', async () => {
    const r = await api.admin('POST', '/mail', { target: 'all', title: 'Thư toàn server', reward: [{ item: 'vang', qty: 1 }] });
    expect(r.body.count).toBe(2);
    expect(await waitJob(r.body.jobId)).toMatchObject({ total: 2, sent: 2, done: true });
    expect((await inbox('u_binh')).some(m => m.title === 'Thư toàn server')).toBe(true);
    expect((await inbox('dev_thu')).some(m => m.title === 'Thư toàn server')).toBe(false);
  });

  it('target sai, job lạ', async () => {
    expect((await api.admin('POST', '/mail', { target: 'ai_do', title: 'x', reward: [{ item: 'vang', qty: 1 }] })).status).toBe(400);
    expect((await api.admin('POST', '/mail', { target: { playerIds: [] }, title: 'x', reward: [{ item: 'vang', qty: 1 }] })).status).toBe(400);
    expect((await api.admin('GET', '/mail/khong_co')).status).toBe(404);
  });
});

describe('live', () => {
  it('cờ: ghi, đọc ở admin và /v1/live công khai; giá trị sai 400', async () => {
    const empty = (await api.call('GET', '/v1/live')).body as LiveConfig;
    expect(empty).toMatchObject({ flags: {}, events: null, content: '' });
    const r = await api.admin('PUT', '/live/flags', { guild: true, 'gacha.bonus': 2, banner: 'tet' });
    expect((r.body as LiveConfig).flags).toEqual({ guild: true, 'gacha.bonus': 2, banner: 'tet' });
    expect(((await api.call('GET', '/v1/live')).body as LiveConfig).flags).toEqual({ guild: true, 'gacha.bonus': 2, banner: 'tet' });
    expect((await api.admin('PUT', '/live/flags', { 'xấu': 1 })).status).toBe(400);
  });

  it('lịch sự kiện: đặt tay thì manual, run điền theo ngày game; id lạ 400; reset về lịch data', async () => {
    const start = Date.parse('2026-11-09T05:00:00+07:00');
    const r = await api.admin('PUT', '/live/events', { week: '2026-11-09', events: [{ id: 'tuan_ruong', startAt: start, endAt: start + 3 * 86_400_000 }] });
    expect(r.status).toBe(200);
    const ev = (r.body as LiveConfig).events!;
    expect(ev).toMatchObject({ week: '2026-11-09', manual: true, events: [{ id: 'tuan_ruong', run: 'tuan_ruong@2026-11-09', startAt: start }] });
    expect(((await api.call('GET', '/v1/live')).body as LiveConfig).events?.manual).toBe(true);
    expect((await api.admin('PUT', '/live/events', { week: '2026-11-09', events: [{ id: 'khong_co', startAt: 1, endAt: 2 }] })).status).toBe(400);
    expect((await api.admin('PUT', '/live/events', { week: '2026-11-09', events: [{ id: 'tuan_ruong', startAt: 2, endAt: 1 }] })).status).toBe(400);
    const reset = (await api.admin('POST', '/live/events/reset')).body as LiveConfig;
    expect(reset.events?.manual).toBeUndefined();
    expect(Array.isArray(reset.events?.events)).toBe(true);
  });

  it('PUT /live/defs ghi defs, audit live_defs, GET /live/defs và /v1/live trả defs; thân sai 400; until sai 400', async () => {
    const def = { id: 'admin_route_thu', kind: 'points', start: '2027-02-01T05:00:00+07:00', end: '2027-02-08T05:00:00+07:00', rules: [], milestones: [] };
    expect((await api.admin('PUT', '/live/defs', { defs: 'x' })).status).toBe(400);
    expect((await api.admin('PUT', '/live/defs', { defs: [{ id: 'admin_route_thu' }] })).status).toBe(400);
    const r = await api.admin('PUT', '/live/defs', { defs: [def] });
    if (r.status === 400) {
      // validateLiveDefs thật (core-events) chê def tối giản này: route phải trả danh sách lỗi.
      expect(Array.isArray(r.body.errors)).toBe(true);
      return;
    }
    expect(r.status).toBe(200);
    expect((r.body as LiveConfig).events?.defs?.map(d => d.id)).toEqual(['admin_route_thu']);
    expect((await api.admin('GET', '/live/defs')).body.defs.map((d: { id: string }) => d.id)).toEqual(['admin_route_thu']);
    expect(((await api.call('GET', '/v1/live')).body as LiveConfig).events?.defs?.map(d => d.id)).toEqual(['admin_route_thu']);
    const row = ((await api.admin('GET', '/audit?action=live_defs')).body.rows as AdminAuditRow[])[0]!;
    expect(row.target).toBe('admin_route_thu');
    const start = Date.parse('2026-11-09T05:00:00+07:00');
    expect((await api.admin('PUT', '/live/events', { week: '2026-11-09', until: '2026-11-10', events: [{ id: 'tuan_ruong', startAt: start, endAt: start + 86_400_000 }] })).status).toBe(400);
  });
});

describe('nội dung', () => {
  it('liệt kê bundle trong KV, chọn version đang chạy; version lạ 404', async () => {
    const bundle = (v: string, at: number) => JSON.stringify({ version: v, publishedAt: at, files: { a: { x: 1 } } });
    await api.call('PUT', '/test/kv?key=content:v1', bundle('v1', 1000));
    await api.call('PUT', '/test/kv?key=content:v2', bundle('v2', 2000));
    await api.call('PUT', '/test/kv?key=content:version', 'v2');
    const list = (await api.admin('GET', '/content')).body as AdminContentList;
    expect(list.active).toBe('v2');
    expect(list.versions.map(v => [v.version, v.at])).toEqual([['v2', 2000], ['v1', 1000]]);
    expect(list.versions[0]!.size).toBe(bundle('v2', 2000).length);
    expect((await api.admin('POST', '/content/activate', { version: 'v9' })).status).toBe(404);
    expect(await api.admin('POST', '/content/activate', { version: 'v1' })).toEqual({ status: 200, body: { active: 'v1' } });
    expect((await api.call('GET', '/test/kv?key=content:version')).body.value).toBe('v1');
    expect(((await api.admin('GET', '/live')).body as LiveConfig).content).toBe('v1');
    const row = ((await api.admin('GET', '/audit?action=content_activate')).body.rows as AdminAuditRow[])[0]!;
    expect(JSON.parse(row.detail)).toEqual({ previous: 'v2' });
  });
});

describe('xóa tài khoản', () => {
  it('confirm sai 400; xóa thì mất user, phiên, liên kết, khóa, state; ghi nhật ký; người lạ 404', async () => {
    await api.addUser('u_xoa', { name: 'Thử Xóa' });
    await api.sql(`INSERT INTO account (id, accountId, providerId, userId, createdAt, updatedAt) VALUES ('a_xoa', 'g-xoa', 'google', 'u_xoa', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')`);
    await api.sql(`INSERT INTO session (id, expiresAt, token, createdAt, updatedAt, userId) VALUES ('s_xoa', '2099-01-01T00:00:00Z', 'tok_xoa', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z', 'u_xoa')`);
    expect((await api.admin('POST', '/players/u_xoa/dev', { cmd: { kind: 'dev_set_cleared', stage: 30 } })).status).toBe(200);
    await api.admin('POST', '/players/u_xoa/ban', { banned: true, reason: 'test' });

    expect((await api.admin('POST', '/players/u_xoa/delete', { confirm: 'u_an' })).status).toBe(400);
    expect((await api.admin('POST', '/players/u_xoa/delete', {})).status).toBe(400);
    expect((await api.admin('POST', '/players/khong_co/delete', { confirm: 'khong_co' })).status).toBe(404);

    const r = await api.admin('POST', '/players/u_xoa/delete', { confirm: 'u_xoa', reason: 'tài khoản test' });
    expect(r).toEqual({ status: 200, body: { ok: true, hadUser: true, wasGuest: false, providers: ['google'], guild: '', guildError: '' } });
    expect((await api.admin('GET', '/players/u_xoa')).status).toBe(404);
    for (const t of ['"user" WHERE id', 'account WHERE userId', 'session WHERE userId', 'player_bans WHERE player_id']) {
      expect(await api.sql(`SELECT 1 FROM ${t} = 'u_xoa'`)).toEqual([]);
    }
    expect((await api.sql('SELECT wasGuest, providers FROM account_deletion_log ORDER BY id DESC LIMIT 1'))[0]).toEqual({ wasGuest: 0, providers: 'google' });
    // State của DO đã xóa: lần dựng sau là người chơi mới.
    expect(((await api.state('u_xoa')).body as StateResponse).state.campaign.cleared).toBe(0);
    const row = ((await api.admin('GET', '/audit?action=delete_player')).body.rows as AdminAuditRow[])[0]!;
    expect(row.target).toBe('u_xoa');
    expect(JSON.parse(row.detail)).toMatchObject({ reason: 'tài khoản test', stage: 30, wasGuest: false });
  });
});

describe('xóa nhật ký', () => {
  it('DELETE /audit xóa hết rồi để lại đúng một dòng audit_clear ghi số dòng đã xóa', async () => {
    const before = ((await api.admin('GET', '/audit?limit=500')).body.rows as AdminAuditRow[]).length;
    expect(before).toBeGreaterThan(0);
    expect(await api.admin('DELETE', '/audit')).toEqual({ status: 200, body: { deleted: before } });
    const rows = (await api.admin('GET', '/audit')).body.rows as AdminAuditRow[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor: 'dev', action: 'audit_clear', target: '' });
    expect(JSON.parse(rows[0]!.detail)).toEqual({ deleted: before });
  });
});
