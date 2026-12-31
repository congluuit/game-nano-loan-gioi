// Bang chiến. Phần thuần: chia cặp chẵn lẻ, khóa ghi danh, thắng thua và xét thời gian, chia ô 3 cổng, sao
// bang ảo, thư thưởng tuần, sao và thời gian từ meta, chọn ô của người ảo, bang ảo soi gương. Phần worker (guildwar-worker.ts,
// createTestHarness): GuildWarHub và GuildWarActor thật, PlayerActor thật kèm hook, bang giả, D1 thật: ghi danh qua route theo giờ
// (chức vụ, đủ người, ghi lại), hết thứ Hai thì ghép (3 bang: một cặp thật, một cặp gặp bang ảo), người vào sau lúc ghép không
// đánh được, trận thật qua start_battle và submit_battle ghi sao vào ô, 2 lượt mỗi ngày (ngày mới bằng nhảy battle), sao giữ cao
// nhất, nhật ký, bang ảo đánh theo ngày, công bố gửi thư thưởng và điểm mùa, xét thời gian khi bằng sao, nhảy giai đoạn bị chặn ở
// production, quay về register ghép lại. Cờ matching (đang ghép cặp) của GuildWarStatus. Người ảo (PlayerActor ảo thật qua
// virtualInit): lịch tickGuildWar tự ghi danh bang ảo một lần, giờ đánh thì tự đánh qua start_battle và submit_battle (tối đa
// TICK_MAX_WAR_FIGHTS trận, mỗi trận một ô khác). Hai cụm (Alpha và w2, cụm theo X-World): hub, cặp, chiến trường riêng, cùng id
// cặp ở hai cụm là hai GuildWarActor khác nhau, bang cụm này không thấy ở cụm kia.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { battleInputFor, battleStats, defaultContent, freshState, lineupOf, stateHash, teamInputOf } from '@nxt/core';
import type { CmdResponse, Command, CmdResult, GuildWarLogEntry, GuildWarMap, GuildWarRankRow, GuildWarStatus, PlayerState, StateResponse } from '@nxt/core';
import { arenaBotTeam, guildWarData, guildWarDayOf, guildWarDayStart, guildWarPoints, guildWarWeekReward, petData, petPower } from '@nxt/data';
import { Rng, simulateBattle, teamPower } from '@nxt/sim';
import type { BattleInput, UnitInput } from '@nxt/sim';
import { pairGuilds, registerLock } from '../src/guildwar/hub-core';
import type { PairRow, WeekRow } from '../src/guildwar/hub-core';
import { weekMails } from '../src/guildwar/rewards';
import { isWarId, makeWarId, naturalPhase, nextPhaseAt } from '../src/guildwar/schedule';
import { phantomSide } from '../src/guildwar/snapshot';
import { layoutCells, phantomStars, winnerOf } from '../src/guildwar/war-core';
import type { WarFinal, WarInit, WarStatusView } from '../src/guildwar/war-core';
import { warOutcome } from '../src/objects/hooks/guildwar';
import { pickWarCell, TICK_MAX_WAR_FIGHTS } from '../src/virtual/guildwar';
import type { WarTickResult } from '../src/virtual/guildwar';

const content = defaultContent();
const PET_ID = petData.order[0]!;
const s0 = freshState(Date.now());
const TEAM: UnitInput[] = teamInputOf(s0, lineupOf(s0, 'campaign'), content);
const POWER = Math.round(teamPower(TEAM, content.sim));
const DAY = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

describe('Bang chiến (thuần)', () => {
  it('chia cặp: chẵn ghép liền kề theo lực, lẻ thì bang yếu nhất gặp bang ảo', () => {
    const g = (id: string, power: number) => ({ guildId: id, power });
    expect(pairGuilds([g('a', 10), g('b', 40), g('c', 30), g('d', 20)]).map(([x, y]) => [x.guildId, y?.guildId])).toEqual([['b', 'c'], ['d', 'a']]);
    expect(pairGuilds([g('a', 10), g('b', 40), g('c', 30)]).map(([x, y]) => [x.guildId, y?.guildId ?? null])).toEqual([['b', 'c'], ['a', null]]);
    expect(pairGuilds([])).toEqual([]);
  });

  it('khóa ghi danh theo thứ tự: bang, đã ghi, giai đoạn, mở tính năng, chức vụ, số người', () => {
    const base = { phase: 'register' as const, registered: false, inGuild: true, role: 'leader', members: 10, unlocked: true };
    expect(registerLock(base)).toBe('');
    expect(registerLock({ ...base, role: 'officer' })).toBe('');
    expect(registerLock({ ...base, inGuild: false })).toMatch(/chưa ở bang/);
    expect(registerLock({ ...base, registered: true })).toMatch(/đã ghi danh/);
    expect(registerLock({ ...base, phase: 'battle' })).toMatch(/Ngoài giờ/);
    expect(registerLock({ ...base, unlocked: false })).toMatch(/chưa mở/);
    expect(registerLock({ ...base, role: 'member' })).toMatch(/bang trưởng/);
    expect(registerLock({ ...base, members: guildWarData.minMembers - 1 })).toMatch(/ít nhất 10/);
  });

  it('thắng thua: nhiều sao thắng, bằng sao thì ít thời gian thắng, bằng cả hai là hòa', () => {
    expect(winnerOf({ stars: 5, time: 999 }, { stars: 4, time: 1 })).toBe('a');
    expect(winnerOf({ stars: 5, time: 300 }, { stars: 5, time: 200 })).toBe('b');
    expect(winnerOf({ stars: 5, time: 200 }, { stars: 5, time: 200 })).toBe('');
    expect(winnerOf({ stars: 0, time: 0 }, { stars: 0, time: 0 })).toBe('');
  });

  it('chia ô 3 cổng vòng tròn theo lực giảm dần, id <cổng>-<thứ tự>', () => {
    const cells = [1, 5, 3, 4, 2].map(p => ({ playerId: `p${p}`, name: `P${p}`, power: p, team: TEAM }));
    const out = layoutCells(cells, 3);
    expect(out.map(c => [c.playerId, c.id])).toEqual([['p5', '1-1'], ['p4', '2-1'], ['p3', '3-1'], ['p2', '1-2'], ['p1', '2-2']]);
  });

  it('sao bang ảo theo tỷ lệ lực chiến', () => {
    expect(phantomStars(120, 100)).toBe(3);
    expect(phantomStars(100, 100)).toBe(2);
    expect(phantomStars(85, 100)).toBe(1);
    expect(phantomStars(84, 100)).toBe(0);
  });

  it('thư tuần: chỉ người đánh từ minAttacks lượt, thắng thua cộng phần mỗi sao, bang ảo không nhận', () => {
    const f: WarFinal = {
      a: { stars: 7, time: 300 }, b: { stars: 4, time: 100 }, winner: 'a',
      contrib: [
        { playerId: 'x', side: 'a', name: 'X', attacks: 2, stars: 4 },
        { playerId: 'y', side: 'a', name: 'Y', attacks: 0, stars: 0 },
        { playerId: 'z', side: 'b', name: 'Z', attacks: 1, stars: 1 }
      ]
    };
    const mails = weekMails('2026-11-09', f, { a: 'Bang A', b: 'Bang B' }, ['a', 'b']);
    expect(mails.map(m => m.playerId)).toEqual(['x', 'z']);
    expect(mails[0]!.mailId).toBe('gw:2026-11-09');
    expect(mails[0]!.mail.reward).toEqual(guildWarWeekReward(true, 4, 2));
    expect(mails[1]!.mail.reward).toEqual(guildWarWeekReward(false, 1, 1));
    expect(mails[0]!.mail.title).toMatch(/Thắng/);
    expect(weekMails('2026-11-09', f, { a: 'A', b: 'B' }, ['a']).map(m => m.playerId)).toEqual(['x']);
  });

  it('sao và thời gian của lượt: meta của core, thiếu thì tính từ win và số còn sống; trận bị hủy là 0', () => {
    const sub = { kind: 'submit_battle', battleId: 'b1', inputs: [], summary: { winner: 0, duration: 42, lost: 1 } } as unknown as Command;
    const res = (meta: Record<string, string | number | boolean>): CmdResult => ({ reward: [], cost: [], meta });
    expect(warOutcome(sub, s0, res({ stars: 2, time: 33.5 }))).toEqual({ stars: 2, time: 33.5 });
    const team = lineupOf(s0, 'campaign').length;
    expect(warOutcome(sub, s0, res({ win: true })).time).toBe(42);
    expect(warOutcome(sub, s0, res({ win: true })).stars).toBe(guildWarData.stars.find(s => team - 1 >= s.alive)?.stars ?? 0);
    expect(warOutcome(sub, s0, res({ rejected: true, stars: 3 }))).toEqual({ stars: 0, time: 0 });
  });

  it('người ảo chọn ô theo sức: ô mạnh nhất không quá sức mình, không có thì ô yếu nhất chưa đủ sao', () => {
    const cells = [{ id: '1-1', power: 300, stars: 0 }, { id: '2-1', power: 200, stars: 3 }, { id: '3-1', power: 150, stars: 1 }, { id: '1-2', power: 100, stars: 0 }];
    expect(pickWarCell(210, cells)).toBe('3-1');
    expect(pickWarCell(90, cells)).toBe('1-2');
    expect(pickWarCell(50, cells.map(c => ({ ...c, stars: 3 })))).toBeNull();
  });

  it('bang ảo soi gương: cùng số ô, lực chiến gần bằng, tất định theo warId', () => {
    // Đội 5 tướng cấp 30 như người đã mở Bang chiến (đội khởi đầu 2 tướng quá yếu, bot không xuống tới).
    const team = (p: number) => arenaBotTeam(new Rng(p), p, 30, 4);
    const real = { guildId: 'g', name: 'G', badge: '', power: 0, cells: [30000, 45000, 60000].map((p, i) => ({ playerId: `p${i}`, name: `P${i}`, power: p, team: team(p) })) };
    const a = phantomSide('2026-11-09~0~1', real);
    expect(a.virtual).toBe(true);
    expect(a.cells).toHaveLength(3);
    a.cells.forEach((c, i) => {
      expect(c.playerId).toBe(`ao:${i + 1}`);
      const want = real.cells[i]!.power;
      expect(Math.abs(c.power - want) / want).toBeLessThan(0.06);
    });
    expect(phantomSide('2026-11-09~0~1', real)).toEqual(a);
  });

  it('lịch: giai đoạn theo ngày game, mốc giai đoạn kế, warId', () => {
    const mon = '2026-11-09';
    const t = guildWarDayStart(mon) + 3_600_000;
    expect(naturalPhase(t)).toMatchObject({ week: mon, phase: 'register' });
    expect(nextPhaseAt(t)).toBe(guildWarDayStart(addDays(mon, 1)));
    expect(naturalPhase(guildWarDayStart(addDays(mon, 5)))).toMatchObject({ week: mon, phase: 'result' });
    expect(naturalPhase(guildWarDayStart(addDays(mon, 6)))).toMatchObject({ week: mon, phase: 'rest' });
    expect(isWarId(makeWarId(mon, 2, 13))).toBe(true);
    expect(isWarId('x~1~1')).toBe(false);
  });
});

// Worker

let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-guildwar-test',
        main: './test/guildwar-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'GUILD', class_name: 'GuildTest' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'GUILD_WAR_HUB', class_name: 'GuildWarHubTest' }, { name: 'GUILD_WAR', class_name: 'GuildWarActor' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildTest', 'WorldBoss', 'SeasonLeaderboard', 'GuildWarHubTest', 'GuildWarActor'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-guildwar-test', database_id: 'nxt-guildwar-test', migrations_dir: 'migrations' }],
        vars: { ENV_NAME: 'dev' }
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
}, 60_000);

afterAll(async () => { await server?.close(); });

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await server.fetch(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
  return { status: res.status, body: (await res.json()) as T };
}

async function get<T>(path: string, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await server.fetch(path, { headers });
  return { status: res.status, body: (await res.json()) as T };
}

async function rpc<T>(path: string, ...args: unknown[]): Promise<T> {
  const r = (await post<{ ok: boolean; value?: T; error?: string }>(path, args)).body;
  if (!r.ok) throw new Error(`${path}: ${r.error}`);
  return r.value as T;
}

const hub = <T>(fn: string, ...args: unknown[]) => rpc<T>(`/hub/${fn}`, ...args);
const war = <T>(id: string, fn: string, ...args: unknown[]) => rpc<T>(`/war/${fn}?id=${encodeURIComponent(id)}`, ...args);
const state = async (name: string): Promise<PlayerState> => (await get<StateResponse>(`/state?name=${name}`)).body.state;

let seq = 0;
async function cmd(name: string, c: Command): Promise<CmdResponse> {
  const base = await state(name);
  return (await post<CmdResponse>(`/cmd?name=${name}`, { cmdId: `gw-${++seq}`, cmd: c, baseHash: stateHash(base) })).body;
}

const api = {
  status: (p: string) => get<GuildWarStatus>('/route/v1/guildwar', { 'X-Player': p }),
  register: (p: string) => post<GuildWarStatus & { error?: string }>('/route/v1/guildwar/register', {}, { 'X-Player': p }),
  map: (p: string) => get<GuildWarMap & { error?: string }>('/route/v1/guildwar/map', { 'X-Player': p }),
  log: (p: string) => get<GuildWarLogEntry[]>('/route/v1/guildwar/log', { 'X-Player': p }),
  ranking: (p: string) => get<GuildWarRankRow[]>('/route/v1/guildwar/ranking', { 'X-Player': p }),
  dev: (p: string, phase: string, env = '') => post<GuildWarStatus & { error?: string }>(`/route/v1/guildwar/dev/phase${env ? `?env=${env}` : ''}`, { phase }, { 'X-Player': p })
};

const member = (gid: string, i: number) => `${gid}-${i}`;

/** Bang giả gid có n người (người 0 bang trưởng, 1 phó bang); ready: những người được đặt bang trong state và qua ải 100. */
async function makeGuild(gid: string, n: number, ready: number[]): Promise<void> {
  const name = `Bang ${gid}`;
  const members = Array.from({ length: n }, (_, i) => ({ playerId: member(gid, i), name: `Người ${gid} ${i}`, role: i === 0 ? 'leader' : i === 1 ? 'officer' : 'member', power: POWER, stage: 100 }));
  await post(`/guild/seed?id=${gid}`, { id: gid, name, badge: 'but_long', members });
  const now = Date.now();
  await post('/db', { sql: `INSERT INTO guilds (id, name, name_key, badge, leader_id, status, member_count, max_members, created_at, updated_at)
    VALUES (?1, ?2, ?3, 'but_long', ?4, 'active', ?5, 30, ?6, ?6)`, params: [gid, name, name.toLowerCase(), member(gid, 0), n, now] });
  for (const m of members) await post('/db', { sql: 'INSERT INTO guild_players (player_id, guild_id, joined_at) VALUES (?1, ?2, ?3)', params: [m.playerId, gid, now] });
  for (const i of ready) await readyPlayer(gid, member(gid, i), members[i]!.role as 'leader' | 'officer' | 'member');
}

async function readyPlayer(gid: string, id: string, role: 'leader' | 'officer' | 'member'): Promise<void> {
  const r = await post<{ ok: boolean; error?: string }>(`/system?name=${id}`, { cmd: { kind: 'guild_sync', guild: { id: gid, name: `Bang ${gid}`, role }, reason: 'join' } });
  if (!r.body.ok) throw new Error(`guild_sync ${id}: ${r.body.error}`);
  const c = await cmd(id, { kind: 'dev_set_cleared', stage: 100 });
  if (!c.ok) throw new Error(`dev_set_cleared ${id}: ${c.error}`);
}

/** Một lượt thật: start_battle guild_war, chạy sim, submit_battle. */
async function fight(id: string, warId: string, cell: string): Promise<{ ok: true; meta: Record<string, unknown>; input: BattleInput } | { ok: false; error: string }> {
  const st = await cmd(id, { kind: 'start_battle', spec: { mode: 'guild_war', war: warId, cell } });
  if (!st.ok) return { ok: false, error: st.error };
  const s = await state(id);
  const session = s.battle.session!;
  const input = battleInputFor(s, session, content);
  const log = simulateBattle(input, content.sim);
  const sub = await cmd(id, { kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) } });
  if (!sub.ok) return { ok: false, error: sub.error };
  return { ok: true, meta: sub.result.meta ?? {}, input };
}

/** Thứ Hai kế tiếp (ngày game) sau hôm nay. */
function nextMonday(): string {
  const today = guildWarDayOf(Date.now());
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, i);
    if (new Date(`${d}T00:00:00Z`).getUTCDay() === 1) return d;
  }
  throw new Error('không tìm thấy thứ Hai');
}

const MON = nextMonday();
const clockAt = (day: string, hours = 1) => post('/hub-clock', { offset: guildWarDayStart(day) + hours * 3_600_000 - Date.now() });

describe('GuildWarHub, GuildWarActor, route, hook', () => {
  let warAB = '';
  let warC = '';

  it('ghi danh theo giờ thứ Hai: chức vụ, đủ người, ghi lại; ngoài giờ bị khóa', async () => {
    await makeGuild('ga', 10, [0, 2, 3, 4]);
    await makeGuild('gb', 10, [0, 2]);
    // Bang trưởng ga và gb cùng mang một Linh Thú (hai bang cộng lực như nhau, thứ tự ghép giữ nguyên); bang trưởng gb lực
    // chiến cao nhất bang nên ngồi ô 1-1.
    for (const id of [member('ga', 0), member('gb', 0)]) {
      const starter = await cmd(id, { kind: 'pet_starter', petId: PET_ID });
      if (!starter.ok) throw new Error(`pet_starter ${id}: ${starter.error}`);
    }
    await makeGuild('gc', 10, [0, 1, 2]);
    await makeGuild('gd', 9, [0]);
    // Thứ Ba tuần này trở về trước: đang không phải giờ ghi danh của tuần kế (đồng hồ hub ở thứ Bảy trước đó).
    await clockAt(addDays(MON, -2));
    expect((await api.status(member('ga', 0))).body).toMatchObject({ phase: 'result', canRegister: false, registerLock: expect.stringMatching(/Ngoài giờ/) });
    await clockAt(MON);
    const s = (await api.status(member('ga', 0))).body;
    expect(s).toMatchObject({ week: MON, phase: 'register', registered: false, matching: false, canRegister: true, registerLock: '', match: null, attacksLeft: 0 });
    expect(s.nextAt).toBe(guildWarDayStart(addDays(MON, 1)));
    expect((await api.register(member('ga', 2))).status).toBe(403);
    const r = await api.register(member('ga', 0));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ registered: true, canRegister: false });
    expect((await api.register(member('ga', 0))).status).toBe(409);
    expect((await api.register(member('gb', 0))).status).toBe(200);
    expect((await api.register(member('gc', 1))).status).toBe(200);
    const d = await api.register(member('gd', 0));
    expect(d.status).toBe(409);
    expect(d.body.error).toMatch(/ít nhất 10/);
    expect((await api.register('khong-bang')).status).toBe(404);
  }, 120_000);

  it('hết thứ Hai thì ghép: 3 bang thành một cặp thật và một cặp gặp bang ảo; ô chia 3 cổng, ô đối thủ kèm đội', async () => {
    await clockAt(addDays(MON, 1));
    const a = (await api.status(member('ga', 0))).body;
    expect(a.phase).toBe('battle');
    expect(a.match).not.toBeNull();
    warAB = a.match!.warId;
    expect(a.match!.them.guildId).toBe('gb');
    expect(a.attacksLeft).toBe(guildWarData.attacksPerDay);
    const c = (await api.status(member('gc', 0))).body;
    warC = c.match!.warId;
    // Bang ảo đánh nhịp đầu ngay lúc vào giai đoạn đánh.
    expect(c.match!.them).toMatchObject({ virtual: true });
    expect(c.match!.them.stars).toBeLessThanOrEqual(6);
    const info = await hub<{ week: WeekRow; pairs: PairRow[] }>('info');
    expect(info.week).toMatchObject({ phase: 'battle', stage: 3 });
    expect(info.pairs).toHaveLength(2);
    const map = (await api.map(member('ga', 0))).body;
    expect(map.us.cells).toHaveLength(10);
    expect(map.them.cells).toHaveLength(10);
    expect(new Set(map.us.cells.map(x => x.gate))).toEqual(new Set([1, 2, 3]));
    expect(map.us.cells.every(x => x.team === undefined)).toBe(true);
    expect(map.them.cells.every(x => (x.team?.length ?? 0) > 0)).toBe(true);
    // Ô của người mang Linh Thú cộng petPower vào lực chiến ô.
    const top = map.them.cells.find(x => x.id === '1-1')!;
    expect(top.playerId).toBe(member('gb', 0));
    expect(top.power).toBe(map.them.cells.find(x => x.id === '2-1')!.power + petPower(PET_ID, petData.starter.level, petData.starter.star));
    // Bản đồ gửi Linh Thú của ô bang địch (để xem trước), ô bang mình và ô không mang thì không có.
    expect(top.pet).toEqual({ petId: PET_ID, level: petData.starter.level, star: petData.starter.star });
    expect(map.them.cells.find(x => x.id === '2-1')!.pet).toBeUndefined();
    expect(map.us.cells.every(x => x.pet === undefined)).toBe(true);
    expect((await api.map(member('gd', 0))).status).toBe(404);
  }, 120_000);

  it('trận thật ghi sao; 2 lượt mỗi ngày; người vào sau lúc ghép không đánh được; ngày mới có lượt mới', async () => {
    const a1 = member('ga', 2);
    const first = await fight(a1, warAB, '1-1');
    if (!first.ok) throw new Error(first.error);
    // Ô 1-1 mang Linh Thú đã chụp: phe địch có right.pet, server chạy lại cùng trận (submit đã khớp).
    expect(first.input.right.pet).toEqual({ petId: PET_ID, level: petData.starter.level, star: petData.starter.star });
    expect(first.meta['cell']).toBe('1-1');
    const st = Number(first.meta['stars']);
    const map = (await api.map(a1)).body;
    expect(map.them.cells.find(x => x.id === '1-1')!.stars).toBe(st);
    expect(map.us.stars).toBe(st);
    const second = await fight(a1, warAB, '2-1');
    expect(second.ok).toBe(true);
    const third = await fight(a1, warAB, '3-1');
    expect(third).toMatchObject({ ok: false, error: expect.stringMatching(/Không đánh được/) });
    expect((await api.status(a1)).body.attacksLeft).toBe(0);
    // Người vào bang sau lúc ghép: có bang trong state nhưng không có ô.
    await readyPlayer('ga', 'ga-late', 'member');
    expect(await fight('ga-late', warAB, '1-1')).toMatchObject({ ok: false });
    // Ô không có, cặp không phải của bang mình.
    expect(await fight(member('ga', 3), warAB, '9-9')).toMatchObject({ ok: false });
    expect(await fight(member('ga', 3), warC, '1-1')).toMatchObject({ ok: false });
    // Ngày mới (bản dev nhảy lại battle): lượt mới.
    expect((await api.dev(member('ga', 0), 'battle')).status).toBe(200);
    expect((await api.status(a1)).body.attacksLeft).toBe(guildWarData.attacksPerDay);
    expect((await fight(a1, warAB, '3-1')).ok).toBe(true);
    const log = (await api.log(a1)).body;
    expect(log).toHaveLength(3);
    expect(log[0]).toMatchObject({ attackerId: a1, attackerGuild: 'Bang ga', cell: '3-1' });
  }, 180_000);

  it('bang ảo đánh nhẹ theo ngày, tất định: mỗi ngày một nhịp', async () => {
    const before = (await api.log(member('gc', 0))).body.filter(e => e.attackerGuild !== 'Bang gc').length;
    expect(before).toBeGreaterThan(0);
    await war(warC, 'tick');
    expect((await api.log(member('gc', 0))).body.filter(e => e.attackerGuild !== 'Bang gc')).toHaveLength(before);
    expect(before).toBe(Math.max(1, Math.floor(10 / 5)) * 2);
  });

  it('sao giữ cao nhất, nộp lại không ghi hai lần, lượt bị core từ chối được trả', async () => {
    const id = member('ga', 4);
    const r = await war<{ token: string; ext: { attacksLeft: number; prevStars: number } }>(warAB, 'reserve', id, 'ga', '1-2');
    expect(r.ext.attacksLeft).toBe(2);
    expect(await war(warAB, 'bind', r.token, 'bx1')).toBe(true);
    expect(await war(warAB, 'record', 'bx1', id, 3, 80)).toMatchObject({ ok: true, gained: 3, stars: 3 });
    expect(await war(warAB, 'record', 'bx1', id, 3, 80)).toMatchObject({ ok: false });
    const r2 = await war<{ token: string; ext: { attacksLeft: number; prevStars: number } }>(warAB, 'reserve', id, 'ga', '1-2');
    expect(r2.ext).toMatchObject({ attacksLeft: 1, prevStars: 3 });
    expect(await war(warAB, 'release', r2.token)).toBe(true);
    const r3 = await war<{ token: string }>(warAB, 'reserve', id, 'ga', '1-2');
    await war(warAB, 'bind', r3.token, 'bx2');
    expect(await war(warAB, 'record', 'bx2', id, 1, 20)).toMatchObject({ ok: true, gained: 0, stars: 3 });
    const cell = (await api.map(id)).body.them.cells.find(x => x.id === '1-2')!;
    expect(cell.stars).toBe(3);
    expect((await war<{ ext: null; reason: string }>(warAB, 'reserve', id, 'ga', '2-2')).reason).toMatch(/Hết lượt/);
  });

  it('công bố: thắng thua, thư thưởng tuần cho người đánh, điểm mùa, câu chat bang; status có kết quả', async () => {
    const s = (await api.status(member('ga', 0))).body;
    const usStars = s.match!.us.stars;
    const themStars = s.match!.them.stars;
    expect((await api.dev(member('ga', 0), 'result')).status).toBe(200);
    const info = await hub<{ week: WeekRow; pairs: PairRow[]; mails: number }>('info');
    expect(info.week).toMatchObject({ phase: 'result', settled: 2 });
    expect(info.pairs.every(p => p.settled === 1)).toBe(true);
    expect(info.mails).toBe(0);
    const pair = info.pairs.find(p => p.war_id === warAB)!;
    expect(pair).toMatchObject({ a_id: 'ga', b_id: 'gb', a_stars: usStars, b_stars: themStars });
    const winA = pair.winner === 'a';
    expect(winA).toBe(usStars > themStars || (usStars === themStars && usStars > 0 && pair.a_time < pair.b_time));
    const a1 = await state(member('ga', 2));
    expect(a1.mail.delivered).toContain(`srv:gw:${MON}`);
    const mail = a1.mail.inbox.find(m => m.source === 'guildwar')!;
    expect(mail.title).toMatch(winA ? /Thắng/ : /Thua|Hòa/);
    // Người không đánh không nhận thư.
    expect((await state(member('ga', 5))).mail.delivered).not.toContain(`srv:gw:${MON}`);
    const st = (await api.status(member('ga', 2))).body;
    expect(st.phase).toBe('result');
    expect(st.result).toMatchObject({ win: winA, myAttacks: 3 });
    const rank = (await api.ranking(member('ga', 0))).body;
    const rowA = rank.find(r => r.guildId === 'ga')!;
    expect(rowA.points).toBe(guildWarPoints(winA, usStars));
    expect(rank.find(r => r.guildId === 'gb')!.points).toBe(guildWarPoints(pair.winner === 'b', themStars));
    expect(rank.some(r => r.guildId.startsWith('ao:'))).toBe(false);
    const chats = (await post<{ ok: boolean; value: string[] }>('/guild/call?id=ga&m=chats', { args: [] })).body.value;
    expect(chats.join(' ')).toMatch(/Bang chiến tuần này/);
    // Đã công bố: không đánh nữa, record bỏ qua.
    expect(await fight(member('ga', 3), warAB, '2-2')).toMatchObject({ ok: false });
    // Không lùi được nếu không về register.
    expect((await api.dev(member('ga', 0), 'battle')).status).toBe(409);
  }, 180_000);

  it('bằng sao thì ít thời gian thắng (cặp dựng tay)', async () => {
    const id = makeWarId('2026-11-02', 9, 1);
    const side = (g: string) => ({ guildId: g, name: g, badge: '', power: 1, cells: [0, 1].map(i => ({ playerId: `${g}${i}`, name: `${g}${i}`, power: 1, team: TEAM })) });
    const init: WarInit = { warId: id, week: '2026-11-02', season: 1, phase: 'battle', bump: 0, a: side('x'), b: side('y') };
    expect(await war(id, 'init', init)).toBe(true);
    expect(await war(id, 'init', init)).toBe(false);
    const hit = async (pid: string, g: string, cell: string, stars: number, time: number, bid: string) => {
      const r = await war<{ token: string }>(id, 'reserve', pid, g, cell);
      await war(id, 'bind', r.token, bid);
      return war(id, 'record', bid, pid, stars, time);
    };
    await hit('x0', 'x', '1-1', 3, 70, 'b1');
    await hit('y0', 'y', '1-1', 3, 50, 'b2');
    const f = await war<WarFinal>(id, 'finish');
    expect(f).toMatchObject({ a: { stars: 3, time: 70 }, b: { stars: 3, time: 50 }, winner: 'b' });
    expect((await war<WarStatusView>(id, 'status', 'x', 'x0')).result).toEqual({ win: false, myStars: 3, myAttacks: 1 });
  });

  it('Cặp vòng cuối mùa đánh ba đội, một lượt cho cả ba trận, ghi sao một lần; bỏ dở ghi 0 sao và vẫn mất lượt', async () => {
    const id = makeWarId('2026-11-23', 9, 1);
    const pid = 'mt-0';
    await readyPlayer('mt', pid, 'member');
    const ids = Object.keys(content.sim.heroes).filter(h => content.sim.heroes[h]!.rarity).slice(0, 16);
    const s0 = await state(pid);
    const hero = Object.values(s0.heroes)[0]!;
    const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name: pid });
    await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify({
      ...s0, heroes: Object.fromEntries(ids.map(h => [h, { ...hero, level: 240, star: 10, equip: [null, null, null, null, null] }])),
      lineups: { ...s0.lineups, campaign: ids.slice(0, 5).map((heroId, cell) => ({ heroId, cell })) }
    }));
    await server.getWorker().evictDurableObject('PLAYER', { name: pid });
    const foe = (from: number) => ids.slice(from, from + 5).map((heroId, cell) => ({ heroId, cell, level: 1, star: 1 }));
    const init: WarInit = {
      warId: id, week: '2026-11-23', season: 1, phase: 'battle', bump: 0,
      a: { guildId: 'mt', name: 'mt', badge: '', power: 1, cells: [{ playerId: pid, name: pid, power: 1, team: foe(0) }] },
      b: { guildId: 'mu', name: 'mu', badge: '', power: 1, cells: [{ playerId: 'mu0', name: 'mu0', power: 1, team: foe(0), extra: [foe(5), foe(10)] }] }
    };
    expect(await war(id, 'init', init)).toBe(true);
    const spec = { mode: 'guild_war', war: id, cell: '1-1', multi: true } as const;
    const left = async () => (await war<WarStatusView>(id, 'status', 'mt', pid)).attacksLeft;
    const round = async (n: number): Promise<Record<string, unknown>> => {
      const st = await cmd(pid, { kind: 'start_battle', spec: { ...spec, ...(n ? { round: n } : {}) } });
      if (!st.ok) throw new Error(st.error);
      const s = await state(pid);
      const log = simulateBattle(battleInputFor(s, s.battle.session!, content), content.sim);
      const sub = await cmd(pid, { kind: 'submit_battle', battleId: s.battle.session!.id, inputs: log.inputs, summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) } });
      if (!sub.ok) throw new Error(sub.error);
      return sub.result.meta ?? {};
    };
    expect(await round(0)).toMatchObject({ decided: false, roundWin: true });
    expect(await left()).toBe(guildWarData.attacksPerDay - 1);
    expect((await war<WarStatusView>(id, 'status', 'mt', pid)).us.stars).toBe(0);
    expect(await round(1)).toMatchObject({ decided: true, win: true, stars: 3, gained: 3 });
    expect(await left()).toBe(guildWarData.attacksPerDay - 1);
    expect((await war<WarStatusView>(id, 'status', 'mt', pid)).us.stars).toBe(3);
    expect((await cmd(pid, { kind: 'start_battle', spec })).ok).toBe(true);
    const quit = await cmd(pid, { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 } });
    if (!quit.ok) throw new Error(quit.error);
    expect(quit.result.forfeit).toMatchObject({ mode: 'guild_war', war: id });
    expect(await left()).toBe(guildWarData.attacksPerDay - 2);
    expect(await war<{ stars: number }[]>(id, 'log', 0)).toMatchObject([{ stars: 0, gained: 0 }, { stars: 3, gained: 3 }]);
    expect((await war<GuildWarMap>(id, 'map', 'mt')).multi).toBe(true);
  }, 120_000);

  it('nhảy giai đoạn bị chặn ở production, giai đoạn sai trả 400', async () => {
    expect((await api.dev(member('ga', 0), 'register', 'production')).status).toBe(403);
    expect((await api.dev(member('ga', 0), 'xyz')).status).toBe(400);
    expect((await api.dev(member('ga', 0), 'battle', 'staging')).status).toBe(409);
  });

  it('dev quay về register rồi ghép lại: thế hệ mới, trừ điểm mùa cũ, giữ đăng ký, cặp mới sạch sao', async () => {
    expect((await api.dev(member('ga', 0), 'register')).status).toBe(200);
    // Điểm mùa của thế hệ cũ bị trừ.
    expect((await api.ranking(member('ga', 0))).body).toEqual([]);
    const s = (await api.status(member('ga', 0))).body;
    expect(s).toMatchObject({ phase: 'register', registered: true, match: null });
    expect((await api.dev(member('ga', 0), 'battle')).status).toBe(200);
    const s2 = (await api.status(member('ga', 0))).body;
    expect(s2.match!.warId).not.toBe(warAB);
    expect(s2.match!.us.stars).toBe(0);
  }, 120_000);
});

describe('Người ảo tự đánh Bang chiến (lịch tickGuildWar)', () => {
  /** Bang ảo: id thành viên v_gv-<i> (isVirtualId), PlayerActor ảo thật. */
  const VG = 'v_gv';

  it('giờ ghi danh: lịch tự ghi danh bang ảo đúng một lần', async () => {
    for (let i = 0; i < 10; i++) {
      const r = await post<{ ok: boolean; error?: string }>(`/vinit?name=${member(VG, i)}`, {});
      if (!r.body.ok) throw new Error(`virtualInit ${member(VG, i)}: ${r.body.error}`);
    }
    await makeGuild(VG, 10, Array.from({ length: 10 }, (_, i) => i));
    const now = Date.now();
    await post('/db', { sql: "INSERT INTO virtual_guilds (guild_id, batch, created_at) VALUES (?1, 'gw', ?2)", params: [VG, now] });
    for (let i = 0; i < 10; i++) {
      await post('/db', {
        sql: "INSERT INTO virtual_players (id, name, batch, day, guild_id, created_at) VALUES (?1, ?2, 'gw', 30, ?3, ?4)",
        params: [member(VG, i), `Ảo ${i}`, VG, now]
      });
    }
    // Về giờ ghi danh (giữ đăng ký của ga, gb, gc).
    expect((await api.dev(member('ga', 0), 'register')).status).toBe(200);
    expect((await api.status(member(VG, 0))).body).toMatchObject({ phase: 'register', registered: false, canRegister: true, matching: false });
    const t1 = (await post<WarTickResult>('/vtick', {})).body;
    expect(t1).toMatchObject({ signups: 1, fights: 0, failed: [] });
    expect((await api.status(member(VG, 0))).body.registered).toBe(true);
    expect((await post<WarTickResult>('/vtick', {})).body).toMatchObject({ signups: 0, fights: 0, failed: [] });
  }, 180_000);

  it('giờ đánh: người ảo tự đánh qua start_battle, submit_battle; tối đa TICK_MAX_WAR_FIGHTS trận một lượt, mỗi trận một ô', async () => {
    expect((await api.dev(member('ga', 0), 'battle')).status).toBe(200);
    const st = (await api.status(member(VG, 0))).body;
    expect(st).toMatchObject({ phase: 'battle', matching: false });
    expect(st.match).not.toBeNull();
    const warId = st.match!.warId;
    const r = (await post<WarTickResult>('/vtick', {})).body;
    expect(r.failed).toEqual([]);
    expect(r.signups).toBe(0);
    expect(r.fights).toBe(TICK_MAX_WAR_FIGHTS);
    const log = (await api.log(member(VG, 0))).body;
    const mine = log.filter(e => e.attackerGuild === `Bang ${VG}`);
    expect(mine).toHaveLength(TICK_MAX_WAR_FIGHTS);
    expect(mine.every(e => e.attackerId.startsWith('v_'))).toBe(true);
    expect(new Set(mine.map(e => e.cell)).size).toBe(TICK_MAX_WAR_FIGHTS);
    expect(mine.reduce((sum, e) => sum + e.gained, 0)).toBe(r.stars);
    // Lượt đã trừ ở GuildWarActor; người ảo đã đánh được ghi lần cuối hoạt động.
    const left = await war<{ playerId: string; left: number }[]>(warId, 'attackersLeft', VG);
    expect(left.reduce((sum, x) => sum + (guildWarData.attacksPerDay - x.left), 0)).toBe(TICK_MAX_WAR_FIGHTS);
    const acted = (await post<{ n: number }[]>('/db', { sql: "SELECT COUNT(*) AS n FROM virtual_players WHERE batch = 'gw' AND last_act_at > 0" })).body;
    expect(acted[0]!.n).toBe(TICK_MAX_WAR_FIGHTS);
  }, 180_000);
});

describe('Hai cụm: Bang chiến không lẫn bang', () => {
  const W = 'w2';
  const X = Array.from({ length: 9 }, (_, i) => `x${i + 1}`);
  const hdr = (p: string, w: string): Record<string, string> => ({ 'X-Player': p, ...(w ? { 'X-World': w } : {}) });
  const statusIn = (p: string, w: string) => get<GuildWarStatus>('/route/v1/guildwar', hdr(p, w));
  const hubIn = <T>(w: string, fn: string, ...args: unknown[]) => rpc<T>(`/hub/${fn}?world=${w}`, ...args);
  const warIn = <T>(w: string, id: string, fn: string, ...args: unknown[]) => rpc<T>(`/war/${fn}?id=${encodeURIComponent(id)}&world=${w}`, ...args);
  const clockIn = (w: string, day: string, hours = 1) => post(`/hub-clock?world=${w}`, { offset: guildWarDayStart(day) + hours * 3_600_000 - Date.now() });

  it('ghi danh, đang ghép, cặp, chiến trường của cụm w2 tách khỏi cụm Alpha', async () => {
    await clockIn(W, MON);
    for (const g of X) {
      await makeGuild(g, 10, [0]);
      const r = await post<GuildWarStatus & { error?: string }>('/route/v1/guildwar/register', {}, hdr(member(g, 0), W));
      expect(r.status, r.body.error).toBe(200);
      expect(r.body).toMatchObject({ registered: true, matching: false });
    }
    // Bang w2 không có tên ở hub Alpha; bang Alpha không có tên ở hub w2.
    expect((await statusIn(member('x1', 0), '')).body).toMatchObject({ registered: false, matching: false, match: null });
    expect((await statusIn(member('ga', 0), W)).body).toMatchObject({ phase: 'register', registered: false, matching: false, match: null });
    expect(await hubIn<{ regs: number }>(W, 'info')).toMatchObject({ regs: X.length });

    // Hết thứ Hai: lần hỏi đầu chỉ chụp được 8 bang (ngân sách một lần gọi) nên bang đã ghi danh thấy đang ghép.
    await clockIn(W, addDays(MON, 1));
    const s1 = (await statusIn(member('x1', 0), W)).body;
    expect(s1).toMatchObject({ phase: 'battle', registered: true, matching: true, match: null, attacksLeft: 0 });
    let s2 = s1;
    for (let i = 0; i < 6 && !s2.match; i++) s2 = (await statusIn(member('x1', 0), W)).body;
    expect(s2.matching).toBe(false);
    expect(s2.match).not.toBeNull();
    expect(X).toContain(s2.match!.us.guildId);

    // 9 bang: 4 cặp thật và một cặp gặp bang ảo, toàn bang w2; hub Alpha không có bang nào của w2.
    const info = await hubIn<{ pairs: PairRow[] }>(W, 'info');
    expect(info.pairs).toHaveLength(5);
    expect(info.pairs.filter(p => p.b_virtual)).toHaveLength(1);
    expect([...new Set(info.pairs.flatMap(p => [p.a_id, p.b_id]).filter(Boolean))].sort()).toEqual([...X].sort());
    const alpha = await hub<{ pairs: PairRow[] }>('info');
    expect(alpha.pairs.length).toBeGreaterThan(0);
    expect(alpha.pairs.some(p => X.includes(p.a_id) || X.includes(p.b_id))).toBe(false);

    // Cùng id cặp (tuần, thế hệ 0, cặp 1) ở hai cụm là hai chiến trường riêng.
    const w1 = info.pairs.find(p => p.idx === 1)!;
    expect(w1.war_id).toBe(makeWarId(MON, 0, 1));
    const wMap = await warIn<GuildWarMap>(W, w1.war_id, 'map', w1.a_id);
    expect(X).toContain(wMap.us.guildId);
    expect(X).toContain(wMap.them.guildId);
    const aMap = await war<GuildWarMap>(w1.war_id, 'map', 'ga');
    expect([aMap.us.guildId, aMap.them.guildId]).toEqual(['ga', 'gb']);
    // Bang Alpha hỏi bản đồ ở cụm w2: không có cặp.
    expect((await get<{ error?: string }>('/route/v1/guildwar/map', hdr(member('ga', 0), W))).status).toBe(404);
  }, 240_000);
});
