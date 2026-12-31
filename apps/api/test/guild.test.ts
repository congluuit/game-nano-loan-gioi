// Bang: GuildActor, PlayerActor (reducer bang của core-guild), route /v1/guild, D1 danh bạ chạy thật trong
// workerd (createTestHarness, như worldboss.test.ts). Mỗi ca dùng người chơi riêng (tên theo ca) để DO sạch.
// Kiểm: tạo (trừ phí, tên trùng không phân biệt hoa thường và dấu, thiếu phí thì hủy và trả tên), vào (open), đơn và duyệt
// (approval), đổi chức, đuổi (chờ rejoinHours), một người chỉ ở một bang khi xin cùng lúc, đóng góp (điểm, cấp, opId chống lặp),
// xin và cho mảnh (thư mảnh tới người xin, phần thừa trả lại), Boss Bang (trận thật trừ máu chung, ngã gửi thư), rời bang (chuyển
// chức, hết người thì giải tán), tìm và gợi ý.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { battleInputFor, battleStats, defaultContent, stateHash } from '@nxt/core';
import type {
  CmdResponse, Command, GuildInfo, GuildListResponse, GuildMeResponse, GuildPublicResponse, PlayerState, StateResponse
} from '@nxt/core';
import { guildData, guildRequestNeed } from '@nxt/data';
import { simulateBattle } from '@nxt/sim';
import type { GuildBossHit, GuildOp } from '../src/objects/GuildActor';
import { cleanGuildName, guildDay, guildNameKey, guildWeek } from '../src/objects/guild-util';
import { guildOpOf } from '../src/objects/hooks/guild';

let server: TestHarness;
const content = defaultContent();

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-guild-test',
        main: './test/guild-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' },
            { name: 'GUILD', class_name: 'GuildActor' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'BOARD', class_name: 'SeasonLeaderboard' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildActor', 'WorldBoss', 'SeasonLeaderboard'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-guild-test', database_id: 'nxt-guild-test', migrations_dir: 'migrations' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

// Tiện ích

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
  return { status: res.status, body: (await res.json()) as T };
}

async function get<T>(path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await server.fetch(path, { headers });
  return { status: res.status, body: (await res.json()) as T };
}

const state = async (name: string): Promise<PlayerState> => (await get<StateResponse>(`/state?name=${name}`)).body.state;

let seq = 0;
async function cmd(name: string, c: Command): Promise<CmdResponse> {
  const base = await state(name);
  return (await post<CmdResponse>(`/cmd?name=${name}`, { cmdId: `g-${++seq}`, cmd: c, baseHash: stateHash(base) })).body;
}

async function ok(name: string, c: Command): Promise<CmdResponse & { ok: true }> {
  const r = await cmd(name, c);
  if (!r.ok) throw new Error(`${c.kind} của ${name}: ${r.error}`);
  return r as CmdResponse & { ok: true };
}

const api = {
  me: (p: string) => get<GuildMeResponse>('/route/guild', { 'X-Player': p }),
  list: (p: string, q = '') => get<GuildListResponse>(`/route/guild/list${q ? `?q=${encodeURIComponent(q)}` : ''}`, { 'X-Player': p }),
  pub: (p: string, id: string) => get<GuildPublicResponse>(`/route/guild/${id}`, { 'X-Player': p }),
  act: <T = GuildMeResponse>(p: string, path: string, body: unknown = {}) => post<T & { error?: string }>(`/route/guild/${path}`, body, { 'X-Player': p })
};

const call = async <T>(id: string, m: string, ...args: unknown[]): Promise<T> => (await post<T>(`/call?id=${id}&m=${m}`, { args })).body;
const db = async <T>(sql: string, ...params: unknown[]): Promise<T[]> => (await post<T[]>('/db', { sql, params })).body;

const gem = (s: PlayerState) => s.items['kimcuong'] ?? 0;

/** Người chơi đủ điều kiện lập bang: qua ải, có kim cương, vàng. */
async function seedPlayer(name: string, gems = 2000) {
  await ok(name, { kind: 'dev_set_cleared', stage: Math.max(guildData.createMinStage, 40) });
  await ok(name, { kind: 'dev_grant', reward: [{ item: 'kimcuong', qty: gems }, { item: 'vang', qty: 200_000 }] });
}

async function createGuild(leader: string, name: string, extra: Record<string, unknown> = {}): Promise<GuildInfo> {
  const r = await api.act(leader, 'create', { name, badge: guildData.badges[0], intro: 'Vào chơi', joinMode: 'open', minStage: 0, ...extra });
  expect(r.status, r.body.error).toBe(200);
  return r.body.guild!;
}

/** Chờ tới khi đủ điều kiện (alarm gửi thư chạy bất đồng bộ trong workerd). */
async function until(check: () => Promise<boolean>, ms = 15_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('quá giờ chờ');
}

/** Tướng bậc có trong request.need (xin mảnh được) và có mảnh riêng. */
function requestHero(): string {
  const id = Object.keys(content.sim.heroes).find(h => {
    const d = content.sim.heroes[h]!;
    return !d.monster && guildRequestNeed(d.rarity, content.guild) > 0 && !!content.items[`manh_${h}`];
  });
  if (!id) throw new Error('không có tướng xin mảnh được');
  return id;
}

// Ca thử

describe('tiện ích thuần', () => {
  it('khóa tên: bỏ dấu, chữ thường, gộp khoảng trắng; tên hợp lệ', () => {
    expect(guildNameKey('  Đào   Viên Kết NGHĨA ')).toBe('dao vien ket nghia');
    expect(guildNameKey('Đào Viên')).toBe(guildNameKey('dao vien'));
    expect(cleanGuildName('  Quạt   Mo ')).toEqual({ name: 'Quạt Mo' });
    expect(cleanGuildName('a')).toHaveProperty('error');
    expect(cleanGuildName('Bang!')).toHaveProperty('error');
  });

  it('tuần bắt đầu thứ hai', () => {
    expect(guildWeek('2026-11-04')).toBe('2026-11-02');
    expect(guildWeek('2026-11-02')).toBe('2026-11-02');
    expect(guildWeek('2026-11-08')).toBe('2026-11-02');
  });

  it('guildOpOf: lấy việc gửi GuildActor từ meta của core; lượt Boss Bang stale thì bỏ', () => {
    const base = { guild: { id: 'g1' }, profile: { name: 'A' }, battle: { session: { spec: { mode: 'guild_boss' } } } } as unknown as PlayerState;
    const sub: Command = { kind: 'submit_battle', battleId: 'b1', inputs: [], summary: { winner: 0, duration: 1 } };
    expect(guildOpOf(sub, base, base, { guildId: 'g1', day: '2026-11-04', damage: 50 })).toEqual({ kind: 'boss', guildId: 'g1', day: '2026-11-04', damage: 50, name: 'A' });
    expect(guildOpOf(sub, base, base, { guildId: 'g1', day: '2026-11-04', damage: 50, stale: true })).toBeNull();
    expect(guildOpOf(sub, base, base, { guildId: 'g1', day: '2026-11-04', damage: 0 })).toBeNull();
    const don: Command = { kind: 'guild_donate', requestId: 'rq-1', qty: 2 };
    expect(guildOpOf(don, base, base, { guildId: 'g1', requestId: 'rq-1', heroId: 'h', qty: 2 })).toMatchObject({ kind: 'donate', qty: 2, heroId: 'h' });
    expect(guildOpOf({ kind: 'claim_idle' } as Command, base, base, {})).toBeNull();
  });
});

describe('GuildActor và route bang', () => {
  it('tạo bang: trừ phí, thành bang trưởng, có trong danh bạ; tên trùng không phân biệt hoa thường và dấu bị từ chối', async () => {
    await seedPlayer('c1-a');
    await seedPlayer('c1-b');
    const before = gem(await state('c1-a'));
    const g = await createGuild('c1-a', 'Đào Viên Một');
    expect(g).toMatchObject({ name: 'Đào Viên Một', level: 1, memberCount: 1, joinMode: 'open' });
    expect(g.members.map(m => [m.playerId, m.role])).toEqual([['c1-a', 'leader']]);
    const s = await state('c1-a');
    expect(s.guild).toMatchObject({ id: g.id, name: 'Đào Viên Một', role: 'leader' });
    expect(gem(s)).toBe(before - guildData.createCost.find(c => c.item === 'kimcuong')!.qty);
    expect(g.logs[0]!.kind).toBe('create');
    const row = await db<{ status: string; member_count: number }>('SELECT status, member_count FROM guilds WHERE id = ?1', g.id);
    expect(row[0]).toMatchObject({ status: 'active', member_count: 1 });

    const dup = await api.act('c1-b', 'create', { name: 'dao vien  MOT', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 });
    expect(dup.status).toBe(409);
    // Đang ở bang thì không lập thêm.
    expect((await api.act('c1-a', 'create', { name: 'Bang Thứ Hai', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 })).status).toBe(409);
    // Tên sai.
    expect((await api.act('c1-b', 'create', { name: 'x', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 })).status).toBe(400);
    expect((await api.act('c1-b', 'create', { name: 'Tên <script>', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 })).status).toBe(400);
  });

  it('thiếu phí: route chặn trước; DO gặp guild_sync bị từ chối thì giải tán, trả tên, không trừ gì', async () => {
    await ok('c2-poor', { kind: 'dev_set_cleared', stage: 40 });
    const s0 = await state('c2-poor');
    expect(gem(s0)).toBeLessThan(500);
    const r = await api.act('c2-poor', 'create', { name: 'Bang Nghèo', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 });
    expect(r.status).toBe(400);
    // Đi thẳng vào DO (như khi số dư đổi giữa lúc route kiểm và lúc trừ).
    await db("INSERT INTO guilds (id, name, name_key, badge, leader_id, status, created_at, updated_at) VALUES ('poor00001', 'Bang Nghèo', ?1, 'x', 'c2-poor', 'pending', 1, 1)", guildNameKey('Bang Nghèo'));
    const res = await call<GuildOp>('poor00001', 'create', {
      guildId: 'poor00001', name: 'Bang Nghèo', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0,
      leaderId: 'c2-poor', leader: { name: 'Nghèo', avatar: '', frame: '', power: 1, bossPower: 1, stage: 40 }
    });
    expect(res.ok).toBe(false);
    const s1 = await state('c2-poor');
    expect(s1.guild.id).toBe('');
    expect(gem(s1)).toBe(gem(s0));
    expect(await db('SELECT id FROM guilds WHERE id = ?1', 'poor00001')).toEqual([]);
    expect(await db('SELECT player_id FROM guild_players WHERE player_id = ?1', 'c2-poor')).toEqual([]);
    expect(await call('poor00001', 'memberOf', 'c2-poor')).toBeNull();
  });

  it('vào bang open, xem công khai, tìm theo tên và gợi ý', async () => {
    await seedPlayer('c3-a');
    await seedPlayer('c3-b');
    const g = await createGuild('c3-a', 'Ngũ Hổ Ba');
    const pub = await api.pub('c3-b', g.id);
    expect(pub.status).toBe(200);
    expect(pub.body.guild).toMatchObject({ id: g.id, memberCount: 1, leaderName: (await state('c3-a')).profile.name });
    const found = await api.list('c3-b', 'ngu ho');
    expect(found.body.guilds.map(x => x.id)).toContain(g.id);
    const suggest = await api.list('c3-b');
    expect(suggest.body.guilds.map(x => x.id)).toContain(g.id);

    const j = await api.act('c3-b', 'join', { guildId: g.id });
    expect(j.status, j.body.error).toBe(200);
    expect(j.body.guild!.members.map(m => m.playerId).sort()).toEqual(['c3-a', 'c3-b']);
    expect((await state('c3-b')).guild).toMatchObject({ id: g.id, role: 'member' });
    expect(await call(g.id, 'memberOf', 'c3-b')).toMatchObject({ role: 'member' });
    expect(j.body.guild!.applicants).toBeUndefined();
    expect((await api.pub('c3-b', 'khongco1')).status).toBe(404);
  });

  it('bang duyệt tay: gửi đơn, bang trưởng thấy đơn và duyệt; phó bang đuổi thành viên, người bị đuổi phải chờ', async () => {
    for (const p of ['c4-a', 'c4-b', 'c4-c']) await seedPlayer(p);
    const g = await createGuild('c4-a', 'Tam Cố Bốn', { joinMode: 'approval' });
    const ap = await api.act('c4-b', 'join', { guildId: g.id });
    expect(ap.status).toBe(200);
    expect(ap.body).toMatchObject({ guild: null, applied: true, pending: [g.id] });
    const lead = await api.me('c4-a');
    expect(lead.body.guild!.applicants!.map(a => a.playerId)).toEqual(['c4-b']);
    // Thành viên thường không duyệt được: c4-c chưa vào nên chưa có bang.
    expect((await api.act('c4-c', 'approve', { playerId: 'c4-b', accept: true })).status).toBe(404);
    const okd = await api.act('c4-a', 'approve', { playerId: 'c4-b', accept: true });
    expect(okd.status, okd.body.error).toBe(200);
    expect(okd.body.guild!.applicants).toEqual([]);
    expect((await state('c4-b')).guild.id).toBe(g.id);
    expect((await api.me('c4-b')).body.pending).toBeUndefined();

    // c4-c vào qua đơn, c4-b lên phó bang rồi đuổi c4-c.
    await api.act('c4-c', 'join', { guildId: g.id });
    await api.act('c4-a', 'approve', { playerId: 'c4-c', accept: true });
    const r1 = await api.act('c4-a', 'role', { playerId: 'c4-b', role: 'officer' });
    expect(r1.status, r1.body.error).toBe(200);
    expect((await state('c4-b')).guild.role).toBe('officer');
    // Phó bang không đuổi được bang trưởng, không đổi chức được.
    expect((await api.act('c4-b', 'kick', { playerId: 'c4-a' })).status).toBe(403);
    expect((await api.act('c4-b', 'role', { playerId: 'c4-c', role: 'officer' })).status).toBe(403);
    const k = await api.act('c4-b', 'kick', { playerId: 'c4-c' });
    expect(k.status, k.body.error).toBe(200);
    expect(k.body.guild!.members.map(m => m.playerId).sort()).toEqual(['c4-a', 'c4-b']);
    expect(k.body.guild!.logs.map(l => l.kind)).toContain('kick');
    const sc = await state('c4-c');
    expect(sc.guild.id).toBe('');
    expect(sc.guild.leftAt).toBeGreaterThan(0);
    const again = await api.act('c4-c', 'join', { guildId: g.id });
    expect(again.status).toBe(403);
    expect((await api.me('c4-c')).body.rejoinAt).toBeGreaterThan(Date.now());
  });

  it('một người xin vào hai bang cùng lúc chỉ vào được một', async () => {
    for (const p of ['c5-a', 'c5-b', 'c5-x']) await seedPlayer(p);
    const g1 = await createGuild('c5-a', 'Bang Năm Một');
    const g2 = await createGuild('c5-b', 'Bang Năm Hai');
    const [r1, r2] = await Promise.all([api.act('c5-x', 'join', { guildId: g1.id }), api.act('c5-x', 'join', { guildId: g2.id })]);
    expect([r1.status, r2.status].filter(s => s === 200)).toHaveLength(1);
    const s = await state('c5-x');
    const inG1 = await call(g1.id, 'memberOf', 'c5-x');
    const inG2 = await call(g2.id, 'memberOf', 'c5-x');
    expect([inG1, inG2].filter(Boolean)).toHaveLength(1);
    expect(s.guild.id).toBe(inG1 ? g1.id : g2.id);
    expect((await db<{ guild_id: string }>('SELECT guild_id FROM guild_players WHERE player_id = ?1', 'c5-x')).map(r => r.guild_id)).toEqual([s.guild.id]);
  });

  it('đóng góp: điểm ngày, tuần, tổng và kinh nghiệm bang; opId gửi lại không cộng hai lần; lên cấp ghi nhật ký', async () => {
    await seedPlayer('c6-a', 5000);
    const g = await createGuild('c6-a', 'Bang Sáu');
    const r = await ok('c6-a', { kind: 'guild_contribute', tier: 'kimcuong' });
    const tier = guildData.contribute.find(t => t.id === 'kimcuong')!;
    expect(r.result.reward).toEqual(tier.reward);
    const info = (await api.me('c6-a')).body.guild!;
    expect(info.exp).toBe(tier.exp);
    expect(info.members[0]).toMatchObject({ contribToday: tier.exp, contribWeek: tier.exp, contribTotal: tier.exp });
    // Cùng mức hôm nay lần hai bị core từ chối.
    expect((await cmd('c6-a', { kind: 'guild_contribute', tier: 'kimcuong' })).ok).toBe(false);
    // Gọi thẳng DO với opId lặp.
    const now = Date.now();
    await call(g.id, 'contribute', 'op-dup', 'c6-a', guildData.levels[1]!, now);
    await call(g.id, 'contribute', 'op-dup', 'c6-a', guildData.levels[1]!, now);
    const after = (await api.me('c6-a')).body.guild!;
    expect(after.exp).toBe(tier.exp + guildData.levels[1]!);
    expect(after.level).toBe(2);
    expect(after.logs.map(l => l.kind)).toContain('level_up');
    // Người ngoài bang không cộng được.
    expect(await call(g.id, 'contribute', 'op-x', 'nguoi-ngoai', 10, now)).toMatchObject({ ok: false });
    // Ngoài bang thì core từ chối (không có ext).
    await seedPlayer('c6-out');
    expect((await cmd('c6-out', { kind: 'guild_contribute', tier: 'vang' })).ok).toBe(false);
  });

  it('xin và cho mảnh: yêu cầu lên bang, mảnh trừ người cho và tới người xin bằng thư; cho thừa thì trả lại', async () => {
    for (const p of ['c7-a', 'c7-b', 'c7-c']) await seedPlayer(p);
    const g = await createGuild('c7-a', 'Bang Bảy');
    await api.act('c7-b', 'join', { guildId: g.id });
    await api.act('c7-c', 'join', { guildId: g.id });
    const hero = requestHero();
    const item = `manh_${hero}`;
    await ok('c7-a', { kind: 'dev_unlock_all_heroes' });
    const rq = await ok('c7-a', { kind: 'guild_request', heroId: hero });
    const requestId = String(rq.result.meta?.['requestId']);
    const need = Number(rq.result.meta?.['need']);
    const info = (await api.me('c7-b')).body.guild!;
    expect(info.requests).toHaveLength(1);
    expect(info.requests[0]).toMatchObject({ id: requestId, playerId: 'c7-a', heroId: hero, need, got: 0, donors: [] });
    // Xin lần hai trong ngày bị từ chối.
    expect((await cmd('c7-a', { kind: 'guild_request', heroId: hero })).ok).toBe(false);

    await ok('c7-b', { kind: 'dev_grant', reward: [{ item, qty: 10 }] });
    const before = (await state('c7-a')).items[item] ?? 0;
    const qty = Math.min(guildData.request.donateMax, need);
    const d = await ok('c7-b', { kind: 'guild_donate', requestId, qty });
    expect(d.result.cost).toEqual([{ item, qty }]);
    expect((await state('c7-b')).items[item]).toBe(10 - qty);
    const after = (await api.me('c7-a')).body.guild!.requests[0]!;
    expect(after).toMatchObject({ got: qty, donors: [{ playerId: 'c7-b', qty }] });
    // Thư mảnh tới người xin; nhận thư thì có mảnh.
    await until(async () => (await state('c7-a')).mail.inbox.some(m => m.reward.some(r => r.item === item)));
    const mail = (await state('c7-a')).mail.inbox.find(m => m.reward.some(r => r.item === item))!;
    expect(mail.reward).toEqual([{ item, qty }]);
    await ok('c7-a', { kind: 'claim_mail', id: mail.id });
    expect((await state('c7-a')).items[item]).toBe(before + qty);
    // Tự cho yêu cầu của mình: không có ext.request nên core từ chối.
    await ok('c7-a', { kind: 'dev_grant', reward: [{ item, qty: 5 }] });
    expect((await cmd('c7-a', { kind: 'guild_donate', requestId, qty: 1 })).ok).toBe(false);

    // Hai người cho cùng lúc vượt phần còn thiếu: DO nhận phần còn trống, trả lại phần thừa bằng thư.
    const left = need - qty;
    const over = await call<{ accepted: number; refund: number }>(g.id, 'donate', 'op-over', 'c7-c', 'C', requestId, hero, left + 2, Date.now());
    expect(over).toEqual({ accepted: Math.min(left, guildData.request.donateMax), refund: left + 2 - Math.min(left, guildData.request.donateMax) });
    await until(async () => (await state('c7-c')).mail.inbox.some(m => m.reward.some(r => r.item === item)));
    const refund = (await state('c7-c')).mail.inbox.find(m => m.reward.some(r => r.item === item))!;
    expect(refund.reward).toEqual([{ item, qty: over.refund }]);
    // Cùng opId gọi lại không ghi thêm.
    expect(await call(g.id, 'donate', 'op-over', 'c7-c', 'C', requestId, hero, left + 2, Date.now())).toEqual(over);
  });

  it('Boss Bang: trận thật trừ máu chung; ngã thì nhật ký và thư thưởng cho mọi người đã đánh', async () => {
    for (const p of ['c8-a', 'c8-b']) await seedPlayer(p);
    const g = await createGuild('c8-a', 'Bang Tám');
    await api.act('c8-b', 'join', { guildId: g.id });
    const day = guildDay(Date.now());
    const boss0 = (await api.me('c8-a')).body.guild!.boss;
    expect(boss0).toMatchObject({ day, killed: false, top: [] });
    expect(boss0.hp).toBe(boss0.maxHp);

    const st = await ok('c8-a', { kind: 'start_battle', spec: { mode: 'guild_boss', boss: boss0.boss } });
    expect(st.result.meta?.['hp']).toBe(boss0.maxHp);
    const s = await state('c8-a');
    const session = s.battle.session!;
    const log = simulateBattle(battleInputFor(s, session, content), content.sim);
    const sub = await ok('c8-a', {
      kind: 'submit_battle', battleId: session.id, inputs: log.inputs,
      summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) }
    });
    const dealt = Number(sub.result.meta?.['damage']);
    expect(dealt).toBeGreaterThan(0);
    const boss1 = (await api.me('c8-a')).body.guild!.boss;
    expect(boss1.hp).toBe(boss0.maxHp - dealt);
    expect(boss1.top).toEqual([{ playerId: 'c8-a', name: s.profile.name, damage: dealt }]);

    // c8-b đánh nốt bằng gọi thẳng DO với sát thương lớn.
    const hit = await call<GuildBossHit>(g.id, 'bossHit', 'op-kill', 'c8-b', 'B', day, boss0.maxHp * 2, Date.now());
    expect(hit).toMatchObject({ hp: 0, killed: true, justKilled: true });
    const again = await call<GuildBossHit>(g.id, 'bossHit', 'op-kill', 'c8-b', 'B', day, 5, Date.now());
    expect(again.skipped).toBe(true);
    const info = (await api.me('c8-a')).body.guild!;
    expect(info.boss).toMatchObject({ hp: 0, killed: true });
    expect(info.logs.map(l => l.kind)).toContain('boss_kill');
    const mailId = `srv:gbk:${g.id}:${day}`;
    await until(async () => (await Promise.all(['c8-a', 'c8-b'].map(state))).every(x => x.mail.delivered.includes(mailId)));
    const m = (await state('c8-a')).mail.inbox.find(x => x.source === 'guild' && x.title.includes('Boss'))!;
    expect(m.reward).toEqual(guildData.boss.killReward);
    // Boss đã ngã thì core không mở lượt mới.
    expect((await cmd('c8-b', { kind: 'start_battle', spec: { mode: 'guild_boss', boss: boss0.boss } })).ok).toBe(false);
  });

  it('rời bang: bang trưởng rời thì chức sang người đóng góp nhiều nhất; hết người thì giải tán và trả tên', async () => {
    for (const p of ['c9-a', 'c9-b', 'c9-c']) await seedPlayer(p, 5000);
    const g = await createGuild('c9-a', 'Bang Chín');
    await api.act('c9-b', 'join', { guildId: g.id });
    await api.act('c9-c', 'join', { guildId: g.id });
    await ok('c9-c', { kind: 'guild_contribute', tier: 'lon' });
    await ok('c9-b', { kind: 'guild_contribute', tier: 'vang' });
    const l = await api.act('c9-a', 'leave');
    expect(l.status, l.body.error).toBe(200);
    expect(l.body.guild).toBeNull();
    expect(l.body.rejoinAt).toBeGreaterThan(Date.now());
    expect((await state('c9-a')).guild.id).toBe('');
    const info = (await api.me('c9-b')).body.guild!;
    expect(info.members.find(m => m.playerId === 'c9-c')!.role).toBe('leader');
    expect((await state('c9-c')).guild.role).toBe('leader');
    expect(info.logs.map(x => x.kind)).toEqual(expect.arrayContaining(['leave', 'leader_change']));
    // Nhường chức: c9-c trao cho c9-b, c9-c thành phó bang.
    const t = await api.act('c9-c', 'role', { playerId: 'c9-b', role: 'leader' });
    expect(t.status, t.body.error).toBe(200);
    expect((await state('c9-b')).guild.role).toBe('leader');
    expect((await state('c9-c')).guild.role).toBe('officer');

    await api.act('c9-c', 'leave');
    const last = await api.act('c9-b', 'leave');
    expect(last.status).toBe(200);
    expect(await db('SELECT id FROM guilds WHERE id = ?1', g.id)).toEqual([]);
    expect(await db('SELECT player_id FROM guild_players WHERE guild_id = ?1', g.id)).toEqual([]);
    expect((await api.pub('c9-b', g.id)).status).toBe(404);
    // Tên đã trả: người khác lập lại được.
    await seedPlayer('c9-d');
    await createGuild('c9-d', 'Bang Chín');
  });

  it('sửa bang: bang trưởng sửa thông tin, phó bang chỉ sửa thông báo, thành viên không sửa được', async () => {
    for (const p of ['c10-a', 'c10-b', 'c10-c']) await seedPlayer(p);
    const g = await createGuild('c10-a', 'Bang Mười');
    await api.act('c10-b', 'join', { guildId: g.id });
    await api.act('c10-c', 'join', { guildId: g.id });
    await api.act('c10-a', 'role', { playerId: 'c10-b', role: 'officer' });
    const s1 = await api.act('c10-a', 'settings', { intro: 'Giới thiệu mới', minStage: 5, badge: guildData.badges[1] });
    expect(s1.status, s1.body.error).toBe(200);
    expect(s1.body.guild).toMatchObject({ intro: 'Giới thiệu mới', minStage: 5, badge: guildData.badges[1] });
    expect((await api.act('c10-b', 'settings', { notice: 'Tối nay đánh boss' })).body.guild!.notice).toBe('Tối nay đánh boss');
    expect((await api.act('c10-b', 'settings', { intro: 'x' })).status).toBe(403);
    expect((await api.act('c10-c', 'settings', { notice: 'y' })).status).toBe(403);
    expect((await api.act('c10-a', 'settings', { badge: 'khong_co' })).status).toBe(400);
    const row = await db<{ intro: string; min_stage: number }>('SELECT intro, min_stage FROM guilds WHERE id = ?1', g.id);
    expect(row[0]).toMatchObject({ intro: 'Giới thiệu mới', min_stage: 5 });
  });
});

// Hai cụm

describe('hai cụm: bang trùng tên được, danh bạ riêng', () => {
  it('cùng tên ở Alpha và s1 đều lập được; trùng trong s1 bị từ chối; tìm, gợi ý, xem, vào chỉ trong cụm; D1 ghi world_id', async () => {
    const W = { 'X-World': 's1' };
    await seedPlayer('w1-alpha');
    await seedPlayer('w1-s1');
    await seedPlayer('w1-s1b');
    await seedPlayer('w1-s1c');
    const a = await createGuild('w1-alpha', 'Song Cụm Hội');
    const r = await post<GuildMeResponse & { error?: string }>('/route/guild/create',
      { name: 'song  cum hoi', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 }, { 'X-Player': 'w1-s1', ...W });
    expect(r.status, r.body.error).toBe(200);
    const s = r.body.guild!;
    expect(s.id).not.toBe(a.id);
    const dup = await post<{ error?: string }>('/route/guild/create',
      { name: 'Song Cụm Hội', badge: guildData.badges[0], intro: '', joinMode: 'open', minStage: 0 }, { 'X-Player': 'w1-s1b', ...W });
    expect(dup.status).toBe(409);
    const rows = await db<{ id: string; world_id: string }>("SELECT id, world_id FROM guilds WHERE name_key = 'song cum hoi' ORDER BY world_id");
    expect(rows).toEqual([{ id: a.id, world_id: '' }, { id: s.id, world_id: 's1' }]);
    expect(await db('SELECT world_id FROM guild_players WHERE player_id = ?1', 'w1-s1')).toEqual([{ world_id: 's1' }]);
    expect(await db("SELECT world_id, name FROM world_objects WHERE ns = 'GUILD' AND name = ?1", `g:${s.id}`)).toEqual([{ world_id: 's1', name: `g:${s.id}` }]);
    // Tìm theo tên: mỗi cụm chỉ thấy bang của mình.
    const findS = await get<GuildListResponse>(`/route/guild/list?q=${encodeURIComponent('song cum')}`, { 'X-Player': 'w1-s1c', ...W });
    expect(findS.body.guilds.map(g => g.id)).toEqual([s.id]);
    const findA = await get<GuildListResponse>(`/route/guild/list?q=${encodeURIComponent('song cum')}`, { 'X-Player': 'w1-alpha' });
    expect(findA.body.guilds.map(g => g.id)).toEqual([a.id]);
    // Gợi ý không có bang cụm khác.
    const sug = await get<GuildListResponse>('/route/guild/list', { 'X-Player': 'w1-s1c', ...W });
    expect(sug.body.guilds.every(g => g.id === s.id)).toBe(true);
    // Xem, vào bang cụm khác: 404.
    expect((await get(`/route/guild/${a.id}`, { 'X-Player': 'w1-s1c', ...W })).status).toBe(404);
    expect((await post('/route/guild/join', { guildId: a.id }, { 'X-Player': 'w1-s1c', ...W })).status).toBe(404);
    const join = await post<GuildMeResponse & { error?: string }>('/route/guild/join', { guildId: s.id }, { 'X-Player': 'w1-s1c', ...W });
    expect(join.status, join.body.error).toBe(200);
    expect(await db('SELECT world_id FROM guild_players WHERE player_id = ?1', 'w1-s1c')).toEqual([{ world_id: 's1' }]);
  });
});
