// Trong workerd thật (createTestHarness, worker server-account-worker.ts, mọi migration): quà máy chủ Alpha một
// lần, beta theo máy chủ (perks, cờ chung, cờ srv:<id>:flags đè), tuổi và điều khoản mức tài khoản (user_legal), giftcode riêng một
// máy chủ, khóa theo tài khoản, chuyển save chỉ vào nhân vật đầu, thư hàng loạt theo máy chủ, xóa tài khoản có nhiều nhân vật.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { BETA_WELCOME_GRANT, serverWelcomeGrantId, stateHash } from '@nxt/core';
import type { CmdResponse, PlayerState, StateResponse } from '@nxt/core';
import { legalData, onlineBeta, onlineServers } from '@nxt/data';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = 'nxt-server-account-test';
const DAY = 86_400_000;
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: ROOT,
    workers: [{
      config: {
        name: NAME,
        main: './test/server-account-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', AUTH_SECRET: 'nxt-server-account-secret-0123456789abcdef', TRUST_CLIENT_FLAGS: '0', STRICT_BATTLE: '0' },
        d1_databases: [{ binding: 'DB', database_name: NAME, database_id: NAME, migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: `${NAME}-kv` }],
        durable_objects: { bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }] },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor'] }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 90_000);

afterAll(async () => { await server?.close(); });

interface Who { player: string; user?: string; server?: string }

async function req(method: string, path: string, who?: Who, body?: unknown) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (who) {
    headers['x-player'] = who.player;
    if (who.user) headers['x-user'] = who.user;
    if (who.server) headers['x-server'] = who.server;
  }
  const res = await server.fetch(`http://api.test${path}`, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, json: (text ? JSON.parse(text) : null) as any };
}

const sql = async (q: string, params: unknown[] = []) => (await req('POST', '/test/sql', undefined, { sql: q, params })).json.results as any[];
const putKv = async (key: string, value: unknown) => expect((await req('PUT', `/test/kv?key=${encodeURIComponent(key)}`, undefined, JSON.stringify(value))).status).toBe(200);
const init = (id: string, serverId: string, extra: Record<string, unknown> = {}) => req('POST', '/test/init', undefined, { id, serverId, skipTutorial: false, ...extra });
const state = async (who: Who) => ((await req('GET', '/v1/state', who)).json as StateResponse).state;
const peek = async (id: string) => (await req('GET', `/test/peek?id=${encodeURIComponent(id)}`)).json as PlayerState;
const qty = (s: PlayerState, item: string) => s.items[item] ?? 0;
let cmdN = 0;
async function cmd(who: Who, c: Record<string, unknown>): Promise<CmdResponse> {
  const st = (await req('GET', '/v1/state', who)).json as StateResponse;
  return (await req('POST', '/v1/cmd', who, { cmdId: `sa-${++cmdN}`, cmd: c, baseHash: stateHash(st.state) })).json as CmdResponse;
}
async function addRole(roleId: string, userId: string, serverId: string, createdAt = Date.now()): Promise<void> {
  await sql('INSERT INTO roles (role_id, user_id, server_id, world_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5)', [roleId, userId, serverId, '', createdAt]);
}

/** Máy chủ thử không có trong sổ (không perks). */
const PLAIN = 'tsrv';

describe('quà máy chủ Alpha', () => {
  it('initRole ở Alpha cấp đủ quà một lần, gọi lại không cấp thêm, mở game không cấp thêm quà Beta', async () => {
    await putKv('live:flags', { beta: true });
    const base = await peek('r_plain_0');
    expect((await init('r_plain_0', PLAIN)).json).toMatchObject({ ok: true });
    expect(qty(await peek('r_plain_0'), 'kimcuong')).toBe(qty(base, 'kimcuong'));

    const r = await init('r_alpha_1', 'alpha');
    expect(r.json).toMatchObject({ ok: true, dup: false });
    const s1 = await peek('r_alpha_1');
    for (const w of onlineServers.alpha.perks.welcome!) expect(qty(s1, w.item) - qty(base, w.item)).toBe(w.qty);
    expect(qty(s1, 'kimcuong') - qty(base, 'kimcuong')).toBe(10_000);
    expect(qty(s1, 'vang') - qty(base, 'vang')).toBe(1_000_000);
    expect(qty(s1, 'phu_thienthu') - qty(base, 'phu_thienthu')).toBe(100);
    expect(qty(s1, 'phu_thuong') - qty(base, 'phu_thuong')).toBe(100);

    expect((await init('r_alpha_1', 'alpha')).json).toMatchObject({ ok: true, dup: true });
    const s2 = await state({ player: 'r_alpha_1', server: 'alpha' });
    expect(qty(s2, 'kimcuong')).toBe(qty(s1, 'kimcuong'));
    expect(qty(s2, 'vang')).toBe(qty(s1, 'vang'));
    expect((await sql('SELECT * FROM beta_welcome WHERE player_id = ?1', ['r_alpha_1']))).toHaveLength(0);
    expect(JSON.stringify(s2)).toContain(serverWelcomeGrantId('alpha'));
    expect(JSON.stringify(s2)).not.toContain(BETA_WELCOME_GRANT);
    // Nhân vật qua initRole không nhận thêm thư bù.
    expect(s2.mail.inbox.filter(m => m.title.startsWith('Quà máy chủ'))).toHaveLength(0);
    await putKv('live:flags', {});
  });

  it('nhân vật Alpha cũ (không qua initRole) nhận bù quà máy chủ bằng thư đúng một lần', async () => {
    const who = { player: 'u_old_alpha', server: 'alpha' };
    const welcomeMails = (s: PlayerState) => s.mail.inbox.filter(m => m.title === 'Quà máy chủ Alpha Test');
    const s1 = await state(who);
    expect(welcomeMails(s1)).toHaveLength(1);
    const mail = welcomeMails(s1)[0]!;
    expect(mail.reward).toEqual(onlineServers.alpha.perks.welcome);
    expect(s1.mail.delivered).toContain('srv:welcome:alpha');
    // Mở game lại không gửi thêm.
    expect(welcomeMails(await state(who))).toHaveLength(1);
    const before = await peek('u_old_alpha');
    const res = await cmd(who, { kind: 'claim_mail', id: mail.id });
    expect(res.ok).toBe(true);
    const after = await peek('u_old_alpha');
    expect(qty(after, 'kimcuong') - qty(before, 'kimcuong')).toBe(10_000);
    expect(qty(after, 'vang') - qty(before, 'vang')).toBe(1_000_000);
    // Thư đã nhận, mở lại vẫn không có thư mới.
    const s3 = await state(who);
    expect(welcomeMails(s3).filter(m => !m.claimed)).toHaveLength(0);
    expect(s3.mail.delivered.filter(d => d === 'srv:welcome:alpha')).toHaveLength(1);
  });

  it('nhân vật cũ đã nhận quà Beta thì không nhận thêm quà máy chủ khi máy chủ có quà về sau', async () => {
    const now = Date.now();
    await sql(
      `INSERT INTO servers (id, name, world_id, status, capacity, role_count, open_at, recommended, perks_json, merged_into, created_at, updated_at)
       VALUES ('wsrv', 'Máy Thử', 'wsrv', 'open', 100, 0, ?1, 0, '{}', '', ?1, ?1)`,
      [now - DAY]
    );
    await addRole('r_old_beta', 'r_old_beta', 'wsrv');
    await putKv('srv:wsrv:flags', { beta: true, beta_gems: 300 });
    const who = { player: 'r_old_beta', server: 'wsrv' };
    const base = await peek('r_old_beta_base');
    const s1 = await state(who);
    expect(qty(s1, 'kimcuong') - qty(base, 'kimcuong')).toBe(300);
    expect(s1.mail.inbox.filter(m => m.title.startsWith('Quà máy chủ'))).toHaveLength(0);

    await sql(`UPDATE servers SET perks_json = ?1 WHERE id = 'wsrv'`, [JSON.stringify({ welcome: [{ item: 'vang', qty: 777 }] })]);
    await putKv('srv:wsrv:flags', {});
    const s2 = await state(who);
    expect(s2.mail.inbox.filter(m => m.title.startsWith('Quà máy chủ'))).toHaveLength(0);
    expect(s2.mail.delivered).not.toContain('srv:welcome:wsrv');

    // Nhân vật cũ khác của máy chủ đó chưa nhận gì thì nhận thư bù theo quà hiện tại của máy chủ.
    await addRole('r_old_w2', 'r_old_w2', 'wsrv');
    const s3 = await state({ player: 'r_old_w2', server: 'wsrv' });
    expect(s3.mail.inbox.filter(m => m.title === 'Quà máy chủ Máy Thử').map(m => m.reward)).toEqual([[{ item: 'vang', qty: 777 }]]);
  });
});

describe('beta theo máy chủ', () => {
  it('Alpha có perks.beta: route beta mở dù cờ chung tắt; máy chủ thường thì không', async () => {
    await putKv('live:flags', {});
    const a = await req('POST', '/v1/beta/ad', { player: 'r_alpha_1', server: 'alpha' }, { placement: 'idle_double' });
    expect(a.status).toBe(200);
    await init('r_plain_1', PLAIN);
    const b = await req('POST', '/v1/beta/ad', { player: 'r_plain_1', server: PLAIN }, { placement: 'idle_double' });
    expect(b.status).toBe(403);
    expect(b.json.code).toBe('beta_off');
  });

  it('cờ srv:<id>:flags đè cờ chung và perks: bật riêng máy chủ thường (kèm quà Beta), tắt riêng Alpha', async () => {
    await putKv('live:flags', {});
    await putKv(`srv:${PLAIN}:flags`, { beta: true, beta_gems: 700 });
    const base = await peek('r_plain_2');
    await init('r_plain_2', PLAIN);
    const s = await state({ player: 'r_plain_2', server: PLAIN });
    expect(qty(s, 'kimcuong') - qty(base, 'kimcuong')).toBe(700);
    expect(await sql('SELECT player_id, gems, server_id FROM beta_welcome WHERE player_id = ?1', ['r_plain_2'])).toEqual([{ player_id: 'r_plain_2', gems: 700, server_id: PLAIN }]);
    expect((await req('POST', '/v1/beta/ad', { player: 'r_plain_2', server: PLAIN }, { placement: 'idle_double' })).status).toBe(200);

    await putKv('srv:alpha:flags', { beta: false });
    expect((await req('POST', '/v1/beta/ad', { player: 'r_alpha_1', server: 'alpha' }, { placement: 'idle_double' })).status).toBe(403);
    // Cờ chung bật nhưng cờ riêng máy chủ tắt thì vẫn tắt.
    await putKv('live:flags', { beta: true });
    expect((await req('POST', '/v1/beta/ad', { player: 'r_alpha_1', server: 'alpha' }, { placement: 'idle_double' })).status).toBe(403);
    await putKv('srv:alpha:flags', {});
    await putKv(`srv:${PLAIN}:flags`, {});
    await putKv('live:flags', {});
    expect((await req('POST', '/v1/beta/ad', { player: 'r_alpha_1', server: 'alpha' }, { placement: 'idle_double' })).status).toBe(200);
    expect(onlineBeta.startGems).toBeGreaterThan(0);
  });
});

describe('tuổi và điều khoản mức tài khoản', () => {
  it('accept_legal ghi user_legal của tài khoản sở hữu; nhân vật khác của tài khoản thấy tuổi đã khai ở GET /v1/account', async () => {
    await addRole('r_legal_1', 'u_legal', PLAIN);
    await addRole('r_legal_2', 'u_legal', 'alpha');
    await init('r_legal_1', PLAIN);
    const who = { player: 'r_legal_1', user: 'u_legal', server: PLAIN };
    const res = await cmd(who, { kind: 'accept_legal', version: legalData.version, birthYear: 2000 });
    expect(res.ok).toBe(true);
    const rows = await sql('SELECT user_id, birth_year, legal_version FROM user_legal WHERE user_id = ?1', ['u_legal']);
    expect(rows).toEqual([{ user_id: 'u_legal', birth_year: 2000, legal_version: legalData.version }]);
    expect(await sql('SELECT * FROM user_legal WHERE user_id = ?1', ['r_legal_1'])).toHaveLength(0);
    const acc = (await req('GET', '/v1/account', { player: 'r_legal_2', user: 'u_legal', server: 'alpha' })).json;
    expect(acc).toMatchObject({ playerId: 'r_legal_2', birthYear: 2000, legalVersion: legalData.version });
  });

  it('nhân vật cũ (roleId = userId) đã khai từ trước: lệnh kế tiếp đồng bộ lên user_legal', async () => {
    const who = { player: 'u_old_legal', server: 'alpha' };
    expect((await cmd(who, { kind: 'accept_legal', version: legalData.version, birthYear: 1995 })).ok).toBe(true);
    expect(await sql('SELECT birth_year FROM user_legal WHERE user_id = ?1', ['u_old_legal'])).toEqual([{ birth_year: 1995 }]);
  });
});

describe('giftcode theo máy chủ', () => {
  it('mã riêng Alpha bị từ chối ở máy chủ khác; mã riêng máy chủ đúng thì dùng được và giftcode_redeems ghi server_id', async () => {
    const now = Date.now();
    for (const [code, sid] of [['ALPHAONLY1', 'alpha'], ['TSRVONLY1', PLAIN], ['ALLSRV1', '']] as const) {
      await sql(
        `INSERT INTO giftcodes (code, reward, title, max_uses, used, starts_at, expires_at, disabled, note, created_by, created_at, server_id)
         VALUES (?1, ?2, '', 0, 0, ?3, ?4, 0, '', 'test', ?3, ?5)`,
        [code, JSON.stringify([{ item: 'vang', qty: 123 }]), now - 1000, now + DAY, sid]
      );
    }
    await addRole('r_gift_1', 'u_gift', PLAIN);
    await init('r_gift_1', PLAIN);
    const who = { player: 'r_gift_1', user: 'u_gift', server: PLAIN };
    const bad = await cmd(who, { kind: 'redeem_code', code: 'alphaonly1' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error).toContain('máy chủ');
    const before = qty(await peek('r_gift_1'), 'vang');
    expect((await cmd(who, { kind: 'redeem_code', code: 'TSRVONLY1' })).ok).toBe(true);
    expect((await cmd(who, { kind: 'redeem_code', code: 'ALLSRV1' })).ok).toBe(true);
    const redeemed = await sql('SELECT code, server_id FROM giftcode_redeems WHERE player_id = ?1 ORDER BY code', ['r_gift_1']);
    expect(redeemed).toEqual([{ code: 'ALLSRV1', server_id: PLAIN }, { code: 'TSRVONLY1', server_id: PLAIN }]);
    expect(await sql('SELECT * FROM giftcode_redeems WHERE code = ?1', ['ALPHAONLY1'])).toHaveLength(0);
    // Phần thưởng tới qua thư hoặc thẳng kho tùy core; ít nhất không mất gì.
    expect(qty(await peek('r_gift_1'), 'vang')).toBeGreaterThanOrEqual(before);
  });
});

describe('khóa, chuyển save, thư hàng loạt', () => {
  it('khóa theo tài khoản chặn mọi nhân vật; khóa một nhân vật không chặn nhân vật khác', async () => {
    await sql("INSERT INTO player_bans (player_id, reason, at, banned_by) VALUES ('u_ban', 'gian lận', 0, 'test'), ('r_ban_b', 'spam', 0, 'test')");
    const r1 = await req('GET', '/v1/state', { player: 'r_ban_a', user: 'u_ban', server: PLAIN });
    expect(r1.status).toBe(403);
    expect(r1.json).toMatchObject({ code: 'banned', reason: 'gian lận' });
    expect((await req('GET', '/v1/state', { player: 'r_ban_b', user: 'u_ok', server: PLAIN })).status).toBe(403);
    expect((await req('GET', '/v1/state', { player: 'r_ban_c', user: 'u_ok', server: PLAIN })).status).toBe(200);
  });

  it('save máy chỉ chuyển vào nhân vật đầu tiên của tài khoản', async () => {
    await addRole('r_imp_1', 'u_imp', PLAIN, 1000);
    await addRole('r_imp_2', 'u_imp', 'alpha', 2000);
    const r = await req('POST', '/v1/account/import', { player: 'r_imp_2', user: 'u_imp', server: 'alpha' }, { save: {}, savedAt: 1 });
    expect(r.status).toBe(409);
    expect(r.json).toMatchObject({ ok: false, code: 'already_imported' });
    // Nhân vật đầu đi tiếp vào DO (save rỗng thì DO trả invalid, không phải bị chặn ở đây).
    const ok = await req('POST', '/v1/account/import', { player: 'r_imp_1', user: 'u_imp', server: PLAIN }, { save: {}, savedAt: 1 });
    expect(ok.json?.code).not.toBe('already_imported');
  });

  it('thư target all theo máy chủ chỉ tới nhân vật của máy chủ đó, bỏ người ảo', async () => {
    await addRole('r_mail_1', 'u_mail_1', 'mailsrv');
    await addRole('r_mail_2', 'u_mail_2', 'mailsrv');
    await addRole('v_mail_3', 'v_mail_3', 'mailsrv');
    await addRole('r_mail_4', 'u_mail_4', 'othersrv');
    const job = (await req('POST', '/test/mail', undefined, { target: 'all', serverId: 'mailsrv', title: 'Thư máy chủ', reward: [{ item: 'vang', qty: 1 }] })).json;
    expect(job).toMatchObject({ total: 2, sent: 2, done: true });
    expect(await sql('SELECT server_id FROM admin_mail_jobs WHERE id = ?1', [job.jobId])).toEqual([{ server_id: 'mailsrv' }]);
    const inbox = (s: PlayerState) => s.mail.inbox.filter(m => m.title === 'Thư máy chủ');
    expect(inbox(await peek('r_mail_1'))).toHaveLength(1);
    expect(inbox(await peek('r_mail_4'))).toHaveLength(0);
  });
});

describe('xóa tài khoản có nhiều nhân vật', () => {
  it('cron xóa mọi nhân vật (cả nhân vật cũ), dòng roles, user_legal, đếm lại role_count', async () => {
    const now = Date.now();
    await sql('INSERT INTO "user" (id, name, email, emailVerified, image, createdAt, updatedAt, isGuest) VALUES (?1, ?1, ?2, 0, NULL, ?3, ?3, 1)', ['u_del', 'u_del@test', now]);
    await addRole('r_del_1', 'u_del', 'alpha');
    await addRole('r_del_2', 'u_del', PLAIN);
    await init('r_del_1', 'alpha');
    await init('r_del_2', PLAIN);
    await state({ player: 'u_del', server: 'alpha' });
    await sql('INSERT INTO user_legal (user_id, birth_year, legal_version, accepted_at) VALUES (?1, 2001, 1, 1)', ['u_del']);
    await sql('UPDATE servers SET role_count = 99 WHERE id = ?1', ['alpha']);
    await sql('INSERT INTO account_deletions ("userId", "requestedAt", "deleteAt") VALUES (?1, ?2, ?3)', ['u_del', now - 10 * DAY, now - DAY]);
    expect(qty(await peek('r_del_1'), 'vang')).toBeGreaterThanOrEqual(1_000_000);

    const rep = (await req('POST', `/test/cron?now=${now}`)).json;
    expect(rep).toMatchObject({ deleted: 1, roles: 3, failed: 0 });
    expect(await sql('SELECT * FROM roles WHERE user_id = ?1', ['u_del'])).toHaveLength(0);
    expect(await sql('SELECT * FROM user_legal WHERE user_id = ?1', ['u_del'])).toHaveLength(0);
    expect(await sql('SELECT * FROM "user" WHERE id = ?1', ['u_del'])).toHaveLength(0);
    const count = (await sql("SELECT COUNT(*) AS n FROM roles WHERE server_id = 'alpha'"))[0].n;
    expect(await sql("SELECT role_count FROM servers WHERE id = 'alpha'")).toEqual([{ role_count: count }]);
    // DO đã wipe: đọc lại là save mới, không còn quà Alpha.
    expect(qty(await peek('r_del_1'), 'vang')).toBeLessThan(1_000_000);
    expect(JSON.stringify(await peek('r_del_1'))).not.toContain(serverWelcomeGrantId('alpha'));
  });
});
