// Tuyển Dụng Nội Bộ và Gọi đi làm lại phía server: migration 0027, routes/referral.ts, hooks/referral.ts chạy thật trong
// workerd với hai PlayerActor thật: nhập mã, qua ải 30, người mời nhận thưởng; mọi trường hợp từ chối; chống lạm dụng; xóa tài khoản.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { freshState } from '@nxt/core';
import type { CmdResponse, Command, PlayerState } from '@nxt/core';
import { normReferralCode, referralData } from '@nxt/data';
import { progressLevel } from '../src/objects/hooks/referral';

const DAY = 86_400_000;
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-referral-test',
        main: './test/referral-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        vars: { ENV_NAME: 'dev', VIRTUAL_PLAYERS: '1' },
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' },
            { name: 'GUILD', class_name: 'GuildActor' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildActor', 'WorldBoss', 'SeasonLeaderboard', 'ArenaLadder'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-referral-test', database_id: 'nxt-referral-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-referral-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
  const out = (await res.json()) as T & { error?: string };
  if (res.status >= 500) throw new Error(`${path}: ${out.error}`);
  return { status: res.status, body: out };
}
const db = async <T>(sql: string, ...params: unknown[]) => (await post<T[]>('/db', { sql, params })).body as T[];
const state = async (name: string): Promise<PlayerState> => (await (await server.fetch(`/state?name=${name}`)).json()) as PlayerState;
const cmd = async (name: string, c: Command) => (await post<CmdResponse>(`/cmd?name=${name}`, { cmd: c })).body as CmdResponse;
const system = (name: string, c: Command) => post<{ ok: boolean }>(`/system?name=${name}`, { cmd: c });
const seed = (...players: Array<{ id: string; cleared: number }>) => post('/seed', { players: players.map(p => ({ ...p, name: `Bạn ${p.id}` })) });
const patch = (name: string, p: unknown, fresh = false) => post(`/patch?name=${name}`, { patch: p, fresh });
/** Mỗi người một mạng riêng trừ khi test nói khác. */
const who = (id: string, o: { ip?: string; user?: string } = {}) => ({ 'X-Player': id, 'X-User': o.user ?? id, 'CF-Connecting-IP': o.ip ?? `ip-${id}` });
const codeOf = async (id: string, o: { ip?: string; user?: string; device?: string } = {}) =>
  (await post<{ code: string }>('/ref/referral/me', { device: o.device ?? `may-${id}` }, who(id, o))).body.code;
const bind = (id: string, code: string, o: { ip?: string; user?: string; device?: string } = {}) =>
  post<{ ok: true; name: string }>('/ref/referral/bind', { code, device: o.device ?? `may-${id}` }, who(id, o));
const setStage = async (id: string, cleared: number) => {
  const s = await state(id);
  await patch(id, { campaign: { ...s.campaign, cleared } });
  expect((await cmd(id, { kind: 'daily_reset' })).ok).toBe(true);
};

describe('đường chính', () => {
  it('hai tài khoản: nhập mã, thành bạn, qua ải 30, người mời nhận thưởng', async () => {
    await seed({ id: 'sep', cleared: 40 }, { id: 'moi', cleared: 3 });
    const code = await codeOf('sep');
    expect(normReferralCode(code)).toBe(code);
    expect(await codeOf('sep')).toBe(code);

    const before = await state('moi');
    const r = await bind('moi', code.toLowerCase());
    expect(r).toMatchObject({ status: 200, body: { ok: true, name: 'Bạn sep' } });
    const after = await state('moi');
    expect(after.referral?.by?.id).toBe('sep');
    expect((after.items['phu_thuong'] ?? 0) - (before.items['phu_thuong'] ?? 0)).toBe(10);
    expect((after.items['kimcuong'] ?? 0) - (before.items['kimcuong'] ?? 0)).toBe(200);
    expect(await db('SELECT friend_id FROM friends WHERE player_id = ?1', 'sep')).toEqual([{ friend_id: 'moi' }]);
    expect(await db('SELECT friend_id FROM friends WHERE player_id = ?1', 'moi')).toEqual([{ friend_id: 'sep' }]);
    expect((await state('sep')).referral?.invitees[0]).toMatchObject({ id: 'moi', stage: 3, counted: true, paid: false });
    expect((await cmd('sep', { kind: 'referral_claim', from: 'moi' })).ok).toBe(false);

    await setStage('moi', 30);
    expect((await state('sep')).referral?.invitees[0]?.stage).toBe(30);
    const claim = await cmd('sep', { kind: 'referral_claim', from: 'moi' });
    expect(claim.ok && claim.result.reward).toEqual(referralData.steps[0]!.reward);
    expect((await cmd('sep', { kind: 'referral_claim', from: 'moi' })).ok).toBe(false);

    const s = await state('moi');
    await patch('moi', { entitlements: { ...s.entitlements, paid: 22000 } });
    await cmd('moi', { kind: 'daily_reset' });
    expect((await state('sep')).referral?.invitees[0]?.paid).toBe(true);
  });

  it('chỉ báo người mời khi mốc đổi', async () => {
    const count = async () => ((await (await server.fetch('/syslog?name=sep')).json()) as Command[]).filter(c => c.kind === 'referral_invitee').length;
    const n = await count();
    await cmd('moi', { kind: 'daily_reset' });
    await setStage('moi', 31);
    expect(await count()).toBe(n);
    await setStage('moi', 40);
    expect(await count()).toBe(n + 1);
    const s = freshState(0);
    expect(progressLevel({ ...s, campaign: { ...s.campaign, cleared: 125 } })).toBe('120:0');
  });

  it('nhập mã hai lần bị từ chối, không cấp thêm gói chào', async () => {
    const s = await state('moi');
    const r = await bind('moi', await codeOf('sep'));
    expect(r.status).toBe(409);
    await system('moi', { kind: 'referral_bind', from: 'khac', name: 'x', at: 1 });
    const t = await state('moi');
    expect(t.items['phu_thuong']).toBe(s.items['phu_thuong']);
    expect(t.referral?.by?.id).toBe('sep');
  });

  it('đứt giữa chừng: đã có dòng D1 mà state chưa ghi thì gọi lại chạy tiếp', async () => {
    await seed({ id: 'dut', cleared: 2 });
    await db('INSERT INTO referrals (player_id, owner_id, day, counted, at) VALUES (?1, ?2, ?3, 1, ?4)', 'dut', 'sep', '2026-01-01', Date.now());
    expect((await bind('dut', '')).status).toBe(200);
    expect((await state('dut')).referral?.by?.id).toBe('sep');
    expect((await state('sep')).referral?.invitees.map(i => i.id)).toContain('dut');
  });
});

describe('từ chối', () => {
  it('chưa qua ải 30 thì chưa có mã', async () => {
    await seed({ id: 'non', cleared: 29 });
    const r = await post('/ref/referral/me', {}, who('non'));
    expect(r.status).toBe(403);
  });
  it('mã sai, mã của mình, nhân vật khác cùng tài khoản, giới thiệu vòng ngược', async () => {
    await seed({ id: 'a1', cleared: 40 }, { id: 'a2', cleared: 40 }, { id: 'a3', cleared: 1 });
    const code = await codeOf('a1');
    expect((await bind('a2', 'ZZZZZZ')).status).toBe(404);
    expect((await bind('a2', '??')).status).toBe(404);
    expect((await bind('a1', code)).status).toBe(400);
    expect((await bind('a3', code, { user: 'a1' })).status).toBe(400);
    expect((await bind('a2', code)).status).toBe(200);
    expect((await bind('a1', await codeOf('a2'))).status).toBe(409);
  });
  it('quá 7 ngày đầu', async () => {
    await seed({ id: 'cu', cleared: 5 });
    const s = await state('cu');
    await patch('cu', { profile: { ...s.profile, createdAt: Date.now() - 7 * DAY - 1000 } });
    const r = await bind('cu', await codeOf('sep'));
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/7 ngày/);
  });
  it('người ảo có mã cũng không tính', async () => {
    await post('/seed', { players: [{ id: 'v_ao', name: 'Ảo', cleared: 50, virtual: true }] });
    await seed({ id: 'gap_ao', cleared: 1 });
    await db('INSERT INTO referral_codes (player_id, code, created_at) VALUES (?1, ?2, 1)', 'v_ao', 'AAAAAA');
    expect((await bind('gap_ao', 'AAAAAA')).status).toBe(404);
  });
  it('mỗi mã 20 lượt một ngày', async () => {
    await seed({ id: 'dong', cleared: 40 }, { id: 'thu21', cleared: 1 });
    const code = await codeOf('dong');
    const { dayKey, defaultContent } = await import('@nxt/core');
    const day = dayKey(Date.now(), defaultContent().economy.daily);
    for (let i = 0; i < 20; i++) await db('INSERT INTO referrals (player_id, owner_id, day, counted, at) VALUES (?1, ?2, ?3, 1, 1)', `ma_${i}`, 'dong', day);
    expect((await bind('thu21', code)).status).toBe(429);
    await db('UPDATE referrals SET day = ?1 WHERE player_id = ?2', '2020-01-01', 'ma_0');
    expect((await bind('thu21', code)).status).toBe(200);
  });
});

describe('cùng máy, cùng mạng', () => {
  const counted = async (id: string) => (await db<{ counted: number }>('SELECT counted FROM referrals WHERE player_id = ?1', id))[0]?.counted;
  it('vẫn ghi quan hệ và cấp gói chào nhưng không tính thưởng', async () => {
    await seed({ id: 'chu', cleared: 40 }, ...['m1', 'm2', 'm3', 'm4', 'm5', 'm6'].map(id => ({ id, cleared: 30 })));
    const code = await codeOf('chu');
    await bind('m1', code, { ip: 'ip-chu' });
    await bind('m2', code, { device: 'may-chu' });
    await bind('m3', code);
    await bind('m4', code, { ip: 'ip-m3' });
    expect([await counted('m1'), await counted('m2'), await counted('m3'), await counted('m4')]).toEqual([0, 0, 1, 0]);
    expect((await state('m1')).referral?.by?.id).toBe('chu');
    expect((await cmd('chu', { kind: 'referral_claim', from: 'm1' })).ok).toBe(false);
    expect((await cmd('chu', { kind: 'referral_claim', from: 'm3' })).ok).toBe(true);
    await bind('m5', code, { user: 'm3', ip: 'ip-khac', device: 'may-khac' });
    expect(await counted('m5')).toBe(0);
    await db('UPDATE referral_source SET at = at - ?1', 25 * 3_600_000);
    await bind('m6', code, { ip: 'ip-chu' });
    expect(await counted('m6')).toBe(1);
  });
  it('chỉ lưu bản băm, dọn sau 3 ngày', async () => {
    const rows = await db<{ hash: string }>('SELECT hash FROM referral_source');
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.hash).toMatch(/^[0-9a-f]{32}$/);
    await post('/purge', { now: Date.now() + 4 * DAY });
    expect(await db('SELECT hash FROM referral_source')).toEqual([]);
  });
});

describe('gọi đi làm lại', () => {
  it('gọi bạn đang vắng; bạn quay lại thì hai bên có thư Tim', async () => {
    await seed({ id: 'goi', cleared: 40 }, { id: 'vang', cleared: 40 }, { id: 'la', cleared: 40 });
    const now = Date.now();
    for (const [a, b] of [['goi', 'vang'], ['vang', 'goi']]) await db('INSERT INTO friends (player_id, friend_id, since) VALUES (?1, ?2, 1)', a, b);
    expect((await cmd('goi', { kind: 'comeback_call', to: 'vang' })).ok).toBe(false);
    await db('UPDATE player_card SET last_seen = ?1 WHERE player_id IN (?2, ?3)', now - 9 * DAY, 'vang', 'la');
    expect((await cmd('goi', { kind: 'comeback_call', to: 'la' })).ok).toBe(false);
    const s = await state('vang');
    const old = new Date(now - 9 * DAY).toISOString().slice(0, 10);
    await patch('vang', { daily: { ...s.daily, date: old } });

    expect((await cmd('goi', { kind: 'comeback_call', to: 'vang' })).ok).toBe(true);
    expect((await state('vang')).comeback?.callers.map(c => c.id)).toEqual(['goi']);
    const seen = (await db<{ last_seen: number }>('SELECT last_seen FROM player_card WHERE player_id = ?1', 'vang'))[0]!.last_seen;
    expect(seen).toBe(now - 9 * DAY);

    expect((await cmd('vang', { kind: 'claim_idle' })).ok).toBe(true);
    const back = await state('vang');
    expect(back.comeback?.run?.away).toBeGreaterThanOrEqual(8);
    const tim = (p: PlayerState) => p.mail.inbox.filter(m => m.source === 'comeback').flatMap(m => m.reward);
    expect(tim(back)).toEqual([{ item: 'tim', qty: 10 }]);
    expect(tim(await state('goi'))).toEqual([{ item: 'tim', qty: 10 }]);
    await cmd('vang', { kind: 'daily_reset' });
    expect(tim(await state('goi'))).toHaveLength(1);
  });
  it('cùng bang thì gọi được dù không phải bạn', async () => {
    for (const id of ['goi', 'la']) await patch(id, { guild: { ...(await state(id)).guild, id: 'g1', name: 'Bang' } });
    const r = await cmd('goi', { kind: 'comeback_call', to: 'la' });
    // Người kia chưa vắng theo state của chính họ nên chỉ ghi lượt gọi.
    expect(r.ok).toBe(true);
  });
});

it('xóa tài khoản gỡ mọi dòng, tiến độ sau đó không dựng lại người đã xóa', async () => {
  await post('/wipe?name=sep', {});
  expect(await db('SELECT 1 FROM referrals WHERE owner_id = ?1 OR player_id = ?1', 'sep')).toEqual([]);
  expect(await db('SELECT 1 FROM referral_codes WHERE player_id = ?1', 'sep')).toEqual([]);
  await setStage('moi', 120);
  expect((await state('sep')).referral).toBeUndefined();
});
