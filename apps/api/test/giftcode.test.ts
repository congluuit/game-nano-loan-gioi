// Mã quà do admin tạo trong workerd thật: tạo cố định và ngẫu nhiên, tắt; redeem_code qua /v1/cmd đi
// hook giftcode (prepare tra D1 đưa ctx.ext.giftcode, publish ghi lượt dùng): dùng được, dùng lại, hết lượt, hết hạn, chưa tới giờ,
// đã tắt, tài khoản bị khóa; mã offline (codes.json) vẫn chạy. giữ lượt ở prepare (nhiều người cùng lúc không vượt
// max_uses), mỗi tài khoản một lần qua nhiều nhân vật, gửi lại cùng cmdId không giữ thêm, bị từ chối thì trả lượt.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TestHarness } from 'wrangler';
import { stateHash } from '@nxt/core';
import type { AdminGiftcode, StateResponse } from '@nxt/core';
import { client, startAdminHarness } from './admin-harness';

let server: TestHarness;
let api: ReturnType<typeof client>;
const DAY = 86_400_000;

beforeAll(async () => {
  server = await startAdminHarness('nxt-giftcode-test');
  api = client(server);
}, 90_000);

afterAll(async () => { await server?.close(); });

const redeem = (player: string, code: string) => api.cmd(player, { kind: 'redeem_code', code });
const codes = async () => (await api.admin('GET', '/giftcodes')).body.codes as AdminGiftcode[];
const codeRow = async (code: string) => (await codes()).find(c => c.code === code)!;
const create = (body: Record<string, unknown>) => api.admin('POST', '/giftcodes', body);

describe('tạo, liệt kê, tắt mã', () => {
  it('mã cố định chuẩn hóa viết hoa; trùng thì 409; ghi nhật ký', async () => {
    const r = await create({ code: 'tet 2027', reward: [{ item: 'kimcuong', qty: 300 }], maxUses: 2, expiresAt: Date.now() + DAY, note: 'Tết', title: 'Lì xì Tết' });
    expect(r.status).toBe(200);
    expect(r.body.codes).toHaveLength(1);
    expect(r.body.codes[0]).toMatchObject({ code: 'TET2027', maxUses: 2, used: 0, disabled: false, note: 'Tết', title: 'Lì xì Tết', createdBy: 'dev' });
    expect((await create({ code: 'TET2027', reward: [{ item: 'vang', qty: 1 }], maxUses: 0, expiresAt: Date.now() + DAY })).status).toBe(409);
    const audit = (await api.admin('GET', '/audit?action=giftcode_create')).body.rows;
    expect(audit[0].target).toBe('TET2027');
  });

  it('sinh ngẫu nhiên count mã có tiền tố, không trùng', async () => {
    const r = await create({ prefix: 'nxt', count: 5, reward: [{ item: 'vang', qty: 100 }], maxUses: 1, expiresAt: Date.now() + DAY });
    const list = r.body.codes as AdminGiftcode[];
    expect(list).toHaveLength(5);
    expect(new Set(list.map(c => c.code)).size).toBe(5);
    for (const c of list) expect(c.code).toMatch(/^NXT[A-Z2-9]{8}$/);
    expect((await codes()).length).toBe(6);
  });

  it('thân sai bị từ chối', async () => {
    const base = { reward: [{ item: 'vang', qty: 1 }], maxUses: 0, expiresAt: Date.now() + DAY };
    expect((await create({ ...base, code: 'AB' })).status).toBe(400);
    expect((await create({ ...base, code: 'MÃ-CÓ-DẤU' })).status).toBe(400);
    expect((await create({ ...base, expiresAt: Date.now() - 1 })).status).toBe(400);
    expect((await create({ ...base, count: 5000 })).status).toBe(400);
    expect((await create({ ...base, reward: [] })).status).toBe(400);
    expect((await create({ ...base, maxUses: -1 })).status).toBe(400);
    expect((await create({ ...base, startsAt: Date.now() + 2 * DAY })).status).toBe(400);
  });
});

describe('redeem_code qua server', () => {
  it('dùng được: thư quà vào hộp, used tăng; dùng lại cùng tài khoản bị từ chối', async () => {
    const r = await redeem('p1', ' tet2027 ');
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(true);
    if (!r.body.ok) return;
    expect(r.body.result.meta).toMatchObject({ giftcode: 'TET2027', code: 'gc:TET2027' });
    const st = ((await api.state('p1')).body as StateResponse).state;
    const m = st.mail.inbox.find(x => x.source === 'giftcode')!;
    expect(m).toMatchObject({ title: 'Lì xì Tết', reward: [{ item: 'kimcuong', qty: 300 }] });
    expect(st.mail.redeemed).toContain('gc:TET2027');
    expect((await codeRow('TET2027')).used).toBe(1);

    const again = await redeem('p1', 'TET2027');
    expect(again.body).toMatchObject({ ok: false });
    expect(!again.body.ok && again.body.error).toContain('đã dùng');
    expect((await codeRow('TET2027')).used).toBe(1);
  });

  it('hết lượt toàn server: người thứ hai dùng được, người thứ ba bị từ chối', async () => {
    expect((await redeem('p2', 'TET2027')).body.ok).toBe(true);
    expect((await codeRow('TET2027')).used).toBe(2);
    const r = await redeem('p3', 'TET2027');
    expect(!r.body.ok && r.body.error).toContain('hết lượt');
    expect((await codeRow('TET2027')).used).toBe(2);
  });

  it('dùng lại vẫn bị chặn khi state không còn dấu (D1 giữ lượt dùng theo tài khoản)', async () => {
    await create({ code: 'LAPLAI1', reward: [{ item: 'vang', qty: 5 }], maxUses: 0, expiresAt: Date.now() + DAY });
    await api.sql('INSERT INTO giftcode_redeems (code, player_id, at) VALUES (?, ?, ?)', ['LAPLAI1', 'p5', Date.now()]);
    const r = await redeem('p5', 'laplai1');
    expect(!r.body.ok && r.body.error).toContain('đã dùng');
  });

  it('hết hạn, chưa tới giờ, đã tắt', async () => {
    await create({ code: 'HETHAN1', reward: [{ item: 'vang', qty: 5 }], maxUses: 0, expiresAt: Date.now() + DAY });
    await api.sql('UPDATE giftcodes SET expires_at = ? WHERE code = ?', [Date.now() - 1000, 'HETHAN1']);
    const exp = await redeem('p4', 'HETHAN1');
    expect(!exp.body.ok && exp.body.error).toContain('hết hạn');

    await create({ code: 'SAPTOI1', reward: [{ item: 'vang', qty: 5 }], maxUses: 0, startsAt: Date.now() + DAY, expiresAt: Date.now() + 2 * DAY });
    const early = await redeem('p4', 'SAPTOI1');
    expect(!early.body.ok && early.body.error).toContain('chưa tới giờ');

    await create({ code: 'TATMA1', reward: [{ item: 'vang', qty: 5 }], maxUses: 0, expiresAt: Date.now() + DAY });
    expect((await redeem('p6', 'TATMA1')).body.ok).toBe(true);
    const off = await api.admin('POST', '/giftcodes/tatma1/disable');
    expect(off.body).toMatchObject({ code: 'TATMA1', disabled: true, used: 1 });
    const r = await redeem('p4', 'TATMA1');
    expect(!r.body.ok && r.body.error).toContain('bị tắt');
    expect((await api.admin('POST', '/giftcodes/KHONGCO/disable')).status).toBe(404);
  });

  it('tài khoản bị khóa: /v1/cmd trả 403, lượt dùng không tăng', async () => {
    await create({ code: 'KHOA1234', reward: [{ item: 'vang', qty: 5 }], maxUses: 0, expiresAt: Date.now() + DAY });
    await api.state('dev_bi_khoa');
    expect((await api.admin('POST', '/players/dev_bi_khoa/ban', { banned: true, reason: 'Thử' })).status).toBe(200);
    const r = await redeem('dev_bi_khoa', 'KHOA1234');
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: 'banned' });
    expect((await codeRow('KHOA1234')).used).toBe(0);
  });

  it('nhiều người cùng lúc: không vượt max_uses, used khớp số lượt thành công', async () => {
    await create({ code: 'DONGLOAT1', reward: [{ item: 'vang', qty: 5 }], maxUses: 3, expiresAt: Date.now() + DAY });
    const players = Array.from({ length: 8 }, (_, i) => `dl_${i}`);
    for (const p of players) await api.state(p);
    const res = await Promise.all(players.map(p => redeem(p, 'DONGLOAT1')));
    const ok = res.filter(r => r.body.ok).length;
    expect(ok).toBe(3);
    for (const r of res) if (!r.body.ok) expect(r.body.error).toContain('hết lượt');
    expect((await codeRow('DONGLOAT1')).used).toBe(3);
    expect((await api.sql('SELECT COUNT(*) AS n FROM giftcode_redeems WHERE code = ?', ['DONGLOAT1']))[0].n).toBe(3);
  });

  it('mỗi tài khoản một lần dù có nhân vật ở nhiều máy chủ (roles.user_id)', async () => {
    await create({ code: 'TAIKHOAN1', reward: [{ item: 'vang', qty: 5 }], maxUses: 0, expiresAt: Date.now() + DAY });
    const now = Date.now();
    for (const [role, server] of [['r_tk_a', 'alpha'], ['r_tk_b', 's2']] as const) {
      await api.sql(`INSERT INTO roles (role_id, user_id, server_id, world_id, name, name_key, stage, power, tutorial_done, created_at, last_seen_at)
        VALUES (?, 'u_tk', ?, '', '', '', 0, 0, 0, ?, ?)`, [role, server, now, now]);
    }
    expect((await redeem('r_tk_a', 'TAIKHOAN1')).body.ok).toBe(true);
    const second = await redeem('r_tk_b', 'TAIKHOAN1');
    expect(!second.body.ok && second.body.error).toContain('đã dùng');
    expect((await codeRow('TAIKHOAN1')).used).toBe(1);
    const rows = await api.sql('SELECT player_id, user_id FROM giftcode_redeems WHERE code = ?', ['TAIKHOAN1']);
    expect(rows).toEqual([{ player_id: 'r_tk_a', user_id: 'u_tk' }]);
  });

  it('gửi lại cùng cmdId (kể cả hai lần cùng lúc): một lượt, phản hồi như nhau; lệnh bị từ chối trả lại lượt', async () => {
    await create({ code: 'GUILAI12', reward: [{ item: 'vang', qty: 5 }], maxUses: 2, expiresAt: Date.now() + DAY });
    const p = 'gl_1';
    const st = (await api.state(p)).body as StateResponse;
    const body = { cmdId: 'gl-same-1', cmd: { kind: 'redeem_code', code: 'GUILAI12' }, baseHash: stateHash(st.state) };
    const [a, b] = await Promise.all([api.call('POST', '/v1/cmd', body, { 'X-Dev-Player': p }), api.call('POST', '/v1/cmd', body, { 'X-Dev-Player': p })]);
    const c = await api.call('POST', '/v1/cmd', body, { 'X-Dev-Player': p });
    expect([a.body.ok, b.body.ok, c.body.ok].filter(Boolean).length).toBeGreaterThanOrEqual(1);
    expect(c.body.ok).toBe(a.body.ok || b.body.ok);
    expect((await codeRow('GUILAI12')).used).toBe(1);
    // Mã riêng máy chủ khác: hook account từ chối, không giữ lượt nào.
    await api.sql("UPDATE giftcodes SET server_id = 's9' WHERE code = 'GUILAI12'");
    const other = await redeem('gl_2', 'GUILAI12');
    expect(!other.body.ok && other.body.error).toContain('máy chủ');
    expect((await codeRow('GUILAI12')).used).toBe(1);

    // Core từ chối sau khi đã giữ lượt (state còn dấu gc: mà D1 mất dòng lượt dùng): hook reject trả lại lượt.
    await create({ code: 'TRALAI12', reward: [{ item: 'vang', qty: 5 }], maxUses: 5, expiresAt: Date.now() + DAY });
    expect((await redeem('gl_3', 'TRALAI12')).body.ok).toBe(true);
    await api.sql("DELETE FROM giftcode_redeems WHERE code = 'TRALAI12'");
    await api.sql("UPDATE giftcodes SET used = 0 WHERE code = 'TRALAI12'");
    const dup = await redeem('gl_3', 'TRALAI12');
    expect(dup.body.ok).toBe(false);
    expect((await codeRow('TRALAI12')).used).toBe(0);
    expect(await api.sql("SELECT player_id FROM giftcode_redeems WHERE code = 'TRALAI12'")).toEqual([]);
  });

  it('mã offline trong codes.json (không có ở D1) vẫn dùng được qua server; mã bịa thì sai', async () => {
    const r = await redeem('p7', 'NANOXEPTRAN');
    expect(r.body.ok).toBe(true);
    if (r.body.ok) expect(r.body.result.meta).toMatchObject({ code: 'code_nanoxeptran' });
    const bad = await redeem('p7', 'BIADAT99');
    expect(!bad.body.ok && bad.body.error).toContain('Mã không đúng');
  });
});
