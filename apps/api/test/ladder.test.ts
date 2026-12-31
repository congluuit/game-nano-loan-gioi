// Bậc thang Đấu trường: ArenaLadder thật trong workerd (createTestHarness), bảng điểm cũ giả để nhập
// người cũ, giờ của ladder dời được (ladder-worker.ts). Kiểm: nhập người cũ theo điểm, 30 người leo cùng lúc không trùng ghế, không
// mất ghế, tổng ghế không đổi; khóa hết hạn; đổi chỗ khi mục tiêu đã bị người khác đẩy; ảnh chụp 21:00 và hết mùa; gỡ người ảo.
// Thêm test thuần cho arena/seats.ts, arena/publish.ts.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { dayKey, freshState, lineupOf, makeCtx, teamInputOf } from '@nxt/core';
import type { Command, PlayerState } from '@nxt/core';
import { arenaData, economy, petData, petLevelCap, petPower, seatDayKey, seatNextDailyAt, unlockData } from '@nxt/data';
import type { ArenaSeatFoe, ArenaSeatsBoard } from '@nxt/data';
import { boardName, boardPeriod } from '../src/names';
import type { BoardSubmit } from '../src/objects/SeasonLeaderboard';
import { arenaSeasonAt, LADDER_LOCK_MS, nextSeasonAt } from '../src/objects/ladder-core';
import type { LadderEntry, LadderInfo, LadderResolve } from '../src/objects/ladder-core';
import { foesSeed, seatsExtOf, seatsKind, seatsRequest } from '../src/arena/seats';
import { defendedCmd, ladderEntry } from '../src/arena/publish';

const ctx = makeCtx(Date.now(), 1);
const SIZE = arenaData.seats.size;
const OPEN = unlockData.features.find(f => f.id === arenaData.feature)!.stage;
const s0 = freshState(Date.now());
const TEAM = teamInputOf(s0, lineupOf(s0, 'campaign'), ctx.content);
const entry = (id: string, power = 1000): LadderEntry => ({ playerId: id, name: `Tên ${id}`, power, team: TEAM });

describe('arena/seats.ts, arena/publish.ts (thuần)', () => {
  const now = Date.now();
  const open: PlayerState = { ...s0, campaign: { ...s0.campaign, cleared: OPEN }, daily: { ...s0.daily, date: '' } };
  const today: PlayerState = { ...open, daily: { ...open.daily, date: dayKey(now, economy.daily) } };

  it('seatsKind theo lệnh, lệnh thường chỉ cần ladder khi còn ở ngày game cũ', () => {
    expect(seatsKind({ kind: 'arena_refresh' }, today, now)).toBe('refresh');
    expect(seatsKind({ kind: 'arena_fight', slot: 1 }, today, now)).toBe('fight');
    expect(seatsKind({ kind: 'start_battle', spec: { mode: 'arena', slot: 0 } } as Command, today, now)).toBe('fight');
    expect(seatsKind({ kind: 'claim_arena_season' }, today, now)).toBe('season');
    expect(seatsKind({ kind: 'daily_reset' }, today, now)).toBe('daily');
    expect(seatsKind({ kind: 'arena_submit', win: true }, today, now)).toBe('daily');
    expect(seatsKind({ kind: 'set_lineup', lineup: 'defense', slots: [] } as Command, today, now)).toBeNull();
    expect(seatsKind({ kind: 'set_lineup', lineup: 'defense', slots: [] } as Command, open, now)).toBe('daily');
  });

  it('seatsRequest: lock theo foes[slot], resolve theo run.target khi biết thắng thua, mùa cũ kèm season', () => {
    const foe: ArenaSeatFoe = { rank: 990, slot: 2, kind: 'bot', seat: 990, name: 'Bot', power: 1, level: 1, team: TEAM, line: '' };
    const withFoes: PlayerState = { ...today, arena: { ...today.arena, seatDay: '2026-11-01', foes: [foe, foe, foe] } };
    const f = seatsRequest('fight', { kind: 'arena_fight', slot: 2 }, withFoes, 'p', now, true);
    expect(f.req).toMatchObject({ playerId: 'p', fromKey: '2026-11-01', lockRank: 990, lockSlot: 2 });
    expect(seatsRequest('fight', { kind: 'arena_fight', slot: 3 }, withFoes, 'p', now, true).req.lockRank).toBe(0);
    expect(seatsRequest('refresh', { kind: 'arena_refresh' }, withFoes, 'p', now, true).req.seed).toBe(foesSeed('p', withFoes));
    const run = { slot: 2, offer: { seed: 1, power: 1, points: 1, level: 1, star: 1 }, seed: 1, season: 1, at: now, target: foe };
    const submitting: PlayerState = { ...withFoes, arena: { ...withFoes.arena, run, season: arenaSeasonAt(now) - 1 } };
    const strict = seatsRequest('submit', { kind: 'arena_submit', win: true }, submitting, 'p', now, true);
    expect(strict.req.resolve).toBeUndefined();
    expect(strict.req.season).toBe(arenaSeasonAt(now) - 1);
    const loose = seatsRequest('submit', { kind: 'arena_submit', win: false }, submitting, 'p', now, false);
    expect(loose.req.resolve).toEqual({ targetRank: 990, win: false, at: now });
    expect(loose.req.seed).toBeTypeOf('number');
    // submit_battle sai phiên thì không xét.
    const bad = seatsRequest('submit', { kind: 'submit_battle', battleId: 'x', inputs: [], summary: { winner: 0, duration: 1 } } as Command, submitting, 'p', now, true);
    expect(bad.req.resolve).toBeUndefined();
  });

  it('seatsExtOf: fight luôn có lock (null khi không khóa được), result chỉ có khi đã xét', () => {
    expect(seatsExtOf('fight', { rank: 1005, bestRank: 1005, daily: [] })).toEqual({ rank: 1005, daily: [], lock: null });
    expect(seatsExtOf('submit', { rank: 990, bestRank: 990, result: { rank: 990, swapped: true }, foes: [] }))
      .toEqual({ rank: 990, result: { rank: 990, swapped: true }, foes: [] });
  });

  it('ladderEntry chỉ khi đã mở Đấu trường; defendedCmd chỉ cho người thật', () => {
    expect(ladderEntry(s0, 'p')).toBeNull();
    const e = ladderEntry(open, 'p')!;
    expect(e.team.length).toBeGreaterThan(0);
    expect(e.power).toBeGreaterThan(0);
    const res: LadderResolve = { rank: 990, swapped: true, defender: { kind: 'player', id: 'def', name: 'Thủ', rank: 1005 } };
    expect(defendedCmd(open, 'atk', res, true, 5)).toMatchObject({ defenderId: 'def', cmd: { kind: 'arena_defended', attackerId: 'atk', win: true, delta: 0, at: 5, rank: 1005 } });
    expect(defendedCmd(open, 'atk', { ...res, defender: { kind: 'bot', id: '990', name: 'Bot', rank: 1005 } }, true, 5)).toBeNull();
    expect(defendedCmd(open, 'atk', { rank: 1005, swapped: false }, false, 5)).toBeNull();
  });

  it('ladderEntry mang Linh Thú đang mang, power cộng petPower; không mang thì entry như cũ', () => {
    const pet = { petId: petData.order[0]!, level: 20, star: 2 };
    const withPet: PlayerState = { ...open, pets: { owned: { [pet.petId]: { level: pet.level, star: pet.star } }, active: pet.petId } };
    const base = ladderEntry(open, 'p')!;
    expect('pet' in base).toBe(false);
    expect('flag' in base).toBe(false);
    expect(ladderEntry({ ...open, items: { ...open.items, co_tan_ca: 1 }, meme: { flag: 'tan_ca' } }, 'p')!.flag).toBe('tan_ca');
    const e = ladderEntry(withPet, 'p')!;
    expect(e.pet).toEqual(pet);
    expect(e.power).toBe(base.power + petPower(pet.petId, pet.level, pet.star));
    expect(e.team).toEqual(base.team);
    // Sở hữu mà không mang thì không có pet.
    expect('pet' in ladderEntry({ ...withPet, pets: { ...withPet.pets!, active: undefined } }, 'p')!).toBe(false);
  });
});

let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-ladder-test',
        main: './test/ladder-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'BOARD', class_name: 'ArenaTestBoard' },
            { name: 'LADDER', class_name: 'ArenaLadderTest' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'ArenaTestBoard', 'ArenaLadderTest'] }]
      }
    }]
  });
  await server.listen();
}, 60_000);

afterAll(async () => { await server?.close(); });

async function L<T>(fn: string, ...args: unknown[]): Promise<T> {
  const r = (await (await server.fetch(`/ladder/${fn}`, { method: 'POST', body: JSON.stringify(args) })).json()) as { ok: boolean; value?: T; error?: string };
  if (!r.ok) throw new Error(`${fn}: ${r.error}`);
  return r.value as T;
}

const clock = async (offset: number): Promise<number> =>
  (await (await server.fetch('/ladder-clock', { method: 'POST', body: JSON.stringify({ offset }) })).json()) as number;

const rankOf = async (id: string) => (await L<ArenaSeatsBoard>('board', id, 0, 0)).me.rank;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('ArenaLadder', () => {
  it('lần đầu: 1.000 ghế bot, người cũ trên bảng điểm vào sau bot theo điểm giảm dần kèm đội', async () => {
    const at = Date.now();
    const old: BoardSubmit[] = [
      { playerId: 'old1', name: 'Một', score: 1500, at, power: 500, team: TEAM },
      { playerId: 'old2', name: 'Hai', score: 1200, at, power: 400, team: TEAM },
      { playerId: 'old3', name: 'Ba', score: 1800, at, power: 900, team: TEAM },
      { playerId: 'old4', name: 'Bốn', score: 1000, at, power: 300, team: TEAM },
      { playerId: 'old5', name: 'Năm', score: 1300, at, power: 450, team: TEAM }
    ];
    const name = boardName('arena', boardPeriod('arena', at));
    await server.fetch(`/board/seed?name=${encodeURIComponent(name)}`, { method: 'POST', body: JSON.stringify(old) });
    const info = await L<LadderInfo>('info');
    expect(info).toMatchObject({ size: SIZE, seats: SIZE + 5, players: 5 });
    expect(await L<string[]>('check')).toEqual([]);
    const order = ['old3', 'old1', 'old5', 'old2', 'old4'];
    for (const [i, id] of order.entries()) expect(await rankOf(id)).toBe(SIZE + 1 + i);
    const t = await L<{ team: unknown[]; power: number } | null>('team', 'old3');
    expect(t!.team.length).toBe(TEAM.length);
    expect(t!.power).toBe(900);
    // Bot ghế 1 ngồi hạng 1, đội có lực chiến.
    const b = await L<ArenaSeatsBoard>('board', 'old3');
    expect(b.top).toHaveLength(50);
    expect(b.top[0]).toMatchObject({ rank: 1, kind: 'bot' });
    expect(b.top[0]!.power).toBeGreaterThan(b.top[49]!.power);
    expect(b.around.map(r => r.rank)).toEqual(Array.from({ length: 10 }, (_, i) => SIZE + 1 - 5 + i));
    expect(b.around.find(r => r.me)).toMatchObject({ rank: SIZE + 1, playerId: 'old3' });
  });

  it('join: người mới đứng sau người cuối, gửi lại chỉ cập nhật hồ sơ; người ngoài bảng thấy 4 ghế cuối bảng', async () => {
    const n = (await L<LadderInfo>('info')).seats;
    expect(await L('join', entry('new1'))).toEqual({ rank: n + 1, bestRank: n + 1, joined: true });
    expect(await L('join', { ...entry('new1'), name: 'Đổi Tên' })).toEqual({ rank: n + 1, bestRank: n + 1, joined: false });
    const v = await L<{ rank: number; foes: ArenaSeatFoe[] }>('view', 'new1', 7);
    expect(v.rank).toBe(n + 1);
    expect(v.foes).toHaveLength(arenaData.seats.picks);
    for (const f of v.foes) expect(f.rank).toBeGreaterThan(SIZE - arenaData.seats.outsideSpan);
    expect(v.foes.map(f => f.rank)).toEqual([...v.foes.map(f => f.rank)].sort((a, b) => b - a));
    expect(v.foes[0]).toMatchObject({ kind: 'bot', slot: 0 });
    expect(v.foes[0]!.team.length).toBeGreaterThan(0);
    // Cùng seed cùng bộ.
    expect((await L<{ foes: ArenaSeatFoe[] }>('view', 'new1', 7)).foes).toEqual(v.foes);
  });

  it('Đội chụp có Linh Thú: lock, view, team trả pet; pet hỏng bị bỏ lúc join; gửi lại không mang thì xóa', async () => {
    const pet = { petId: petData.order[0]!, level: 25, star: 2 };
    await L('join', { ...entry('pet_top', 1200), pet });
    await L('join', entry('pet_low'));
    const top = await rankOf('pet_top');
    const f = await L<ArenaSeatFoe>('lock', 'pet_low', top, 2);
    expect(f).toMatchObject({ rank: top, slot: 2, kind: 'player', playerId: 'pet_top', power: 1200, pet });
    expect((await L<{ pet?: unknown }>('team', 'pet_top'))!.pet).toEqual(pet);
    // Pet hỏng (id lạ) bị bỏ ở cleanEntry; cấp vượt trần thì kẹp.
    await L('join', { ...entry('pet_top', 1200), pet: { petId: 'khong_co', level: 1, star: 1 } });
    expect('pet' in (await L<ArenaSeatFoe>('lock', 'pet_low', top))).toBe(false);
    await L('join', { ...entry('pet_top', 1200), pet: { ...pet, level: 9999 } });
    expect((await L<ArenaSeatFoe>('lock', 'pet_low', top)).pet).toEqual({ ...pet, level: petLevelCap(pet.star) });
    await L('join', entry('pet_top', 1200));
    expect('pet' in (await L<{ pet?: unknown }>('team', 'pet_top'))!).toBe(false);
    // Cờ hiệu đi theo ảnh chụp, id lạ bị bỏ, gửi lại không đeo thì xóa.
    await L('join', { ...entry('pet_top', 1200), flag: 'tra_sua' });
    expect((await L<ArenaSeatFoe>('lock', 'pet_low', top)).flag).toBe('tra_sua');
    await L('join', { ...entry('pet_top', 1200), flag: 'la' });
    expect('flag' in (await L<ArenaSeatFoe>('lock', 'pet_low', top))).toBe(false);
    expect(await L<string[]>('check')).toEqual([]);
  });

  it('khóa: mục tiêu phải ở trên mình; nộp không khóa, sai ghế, hết hạn thì không đổi chỗ', async () => {
    await L('join', entry('lk1'));
    const me = await rankOf('lk1');
    expect(await L('lock', 'lk1', me + 1)).toBeNull();
    expect(await L('lock', 'lk1', me)).toBeNull();
    expect((await L<LadderResolve>('resolve', 'lk1', 995, true, Date.now())).reason).toMatch(/Không có khóa/);
    const f = await L<ArenaSeatFoe>('lock', 'lk1', 995, 1);
    expect(f).toMatchObject({ rank: 995, slot: 1, kind: 'bot', seat: 995 });
    expect((await L<LadderResolve>('resolve', 'lk1', 996, true, Date.now())).swapped).toBe(false);
    await L('lock', 'lk1', 995);
    const late = await L<LadderResolve>('resolve', 'lk1', 995, true, Date.now() + LADDER_LOCK_MS + 1000);
    expect(late).toMatchObject({ rank: me, swapped: false });
    expect(late.reason).toMatch(/hết hạn/);
    // Thua: giữ nguyên, có bên phòng thủ để báo.
    await L('lock', 'lk1', 995);
    expect(await L<LadderResolve>('resolve', 'lk1', 995, false, Date.now())).toMatchObject({ rank: me, swapped: false, defender: { kind: 'bot', id: '995', rank: 995 } });
    // Thắng: đổi chỗ, kỷ lục theo.
    await L('lock', 'lk1', 995);
    expect(await L<LadderResolve>('resolve', 'lk1', 995, true, Date.now())).toMatchObject({ rank: 995, swapped: true, defender: { kind: 'bot', rank: me } });
    expect((await L<ArenaSeatsBoard>('board', 'lk1', 0, 0)).me).toEqual({ rank: 995, bestRank: 995 });
    expect(await L<string[]>('check')).toEqual([]);
  });

  it('mục tiêu đã bị người khác đẩy: còn ở trên thì vẫn đổi với họ, đã xuống dưới mình thì giữ nguyên', async () => {
    const at = Date.now();
    await L('join', entry('pa'));
    await L('join', entry('pb'));
    const ra = await rankOf('pa');
    const rb = await rankOf('pb');
    expect(rb).toBe(ra + 1);
    // Cả hai khóa cùng ghế bot 990 (cho phép), A nộp trước.
    expect(await L('lock', 'pa', 990)).toMatchObject({ rank: 990, seat: 990 });
    expect(await L('lock', 'pb', 990)).toMatchObject({ rank: 990, seat: 990 });
    expect(await L<LadderResolve>('resolve', 'pa', 990, true, at)).toMatchObject({ rank: 990, swapped: true });
    // Bot 990 xuống ghế cũ của A (ra), vẫn trên B: B đổi với bot ở ra.
    expect(await L<LadderResolve>('resolve', 'pb', 990, true, at)).toMatchObject({ rank: ra, swapped: true, defender: { kind: 'bot', id: '990', rank: rb } });

    // D đứng trên Z; cả hai khóa A ở 990. Z thắng trước: A xuống chỗ Z (dưới D), nên D thắng cũng không đổi.
    await L('join', entry('pd'));
    await L('join', entry('pz'));
    const rd = await rankOf('pd');
    const rz = await rankOf('pz');
    expect(await L('lock', 'pd', 990)).toMatchObject({ kind: 'player', playerId: 'pa' });
    expect(await L('lock', 'pz', 990)).toMatchObject({ kind: 'player', playerId: 'pa' });
    expect(await L<LadderResolve>('resolve', 'pz', 990, true, at)).toMatchObject({ rank: 990, swapped: true, defender: { kind: 'player', id: 'pa', rank: rz } });
    expect(await L<LadderResolve>('resolve', 'pd', 990, true, at)).toMatchObject({ rank: rd, swapped: false, defender: { kind: 'player', id: 'pa', rank: rz } });
    expect(await rankOf('pa')).toBe(rz);
    expect(await L<string[]>('check')).toEqual([]);
  });

  it('30 người leo cùng lúc (xen kẽ lock và resolve): không trùng ghế, không mất ghế, tổng ghế không đổi', async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `climb${i}`);
    const before = (await L<LadderInfo>('info')).seats;
    await Promise.all(ids.map(id => L('join', entry(id))));
    const total = before + ids.length;
    expect((await L<LadderInfo>('info')).seats).toBe(total);
    const start = new Map(await Promise.all(ids.map(async id => [id, await rankOf(id)] as const)));
    let swaps = 0;
    for (let round = 0; round < 8; round++) {
      const res = await Promise.all(ids.map(async (id, k) => {
        const v = await L<{ foes: ArenaSeatFoe[] }>('view', id, round * 1000 + k);
        if (!v.foes.length) return null;
        // Nửa số người dồn vào ô gần nhất để nhiều người khóa trùng ghế.
        const f = k % 2 ? v.foes[0]! : v.foes[(k + round) % v.foes.length]!;
        await L('lock', id, f.rank, f.slot);
        await sleep(Math.floor(Math.random() * 8));
        return L<LadderResolve>('resolve', id, f.rank, Math.random() < 0.75, Date.now());
      }));
      swaps += res.filter(r => r?.swapped).length;
      expect(await L<string[]>('check')).toEqual([]);
      expect((await L<LadderInfo>('info')).seats).toBe(total);
    }
    expect(swaps).toBeGreaterThan(30);
    const ranks = await Promise.all(ids.map(rankOf));
    expect(new Set(ranks).size).toBe(30);
    expect(ranks.every(r => r >= 1 && r <= total)).toBe(true);
    // Đa số đã vào bảng và đi lên.
    expect(ranks.filter(r => r <= SIZE).length).toBeGreaterThan(15);
    expect(ids.filter((id, i) => ranks[i]! < start.get(id)!).length).toBeGreaterThan(20);
    expect((await L<LadderInfo>('info')).locks).toBeGreaterThanOrEqual(0);
  });

  it('gỡ người (xóa người ảo): người dưới dồn lên, không còn khóa trỏ vào họ', async () => {
    const before = (await L<LadderInfo>('info')).seats;
    const r1 = await rankOf('climb1');
    const below = (await L<ArenaSeatsBoard>('board', 'climb1', 0, 3)).around.find(r => r.rank === r1 + 1)!;
    expect(await L('remove', ['climb1', 'climb2', 'khong-co'])).toBe(2);
    expect((await L<LadderInfo>('info')).seats).toBe(before - 2);
    expect(await rankOf('climb1')).toBe(0);
    expect(await L<string[]>('check')).toEqual([]);
    if (below.playerId && below.playerId !== 'climb2') expect(await rankOf(below.playerId)).toBeLessThan(r1 + 1);
    expect(await L<string[]>('ids', 'climb')).not.toContain('climb1');
  });

  it('chụp hạng 21:00: hạng lúc mốc, đổi chỗ sau mốc không đổi ảnh; hết mùa chụp hạng mùa cũ', async () => {
    const real = Date.now();
    const at = await clock(seatNextDailyAt(real) - real + 1000);
    const key = seatDayKey(at);
    const r = await rankOf('climb3');
    const prev = (await L<{ day: string }[]>('daily', 'climb3', '')).filter(x => x.day < key);
    expect(await L('daily', 'climb3', '')).toEqual([...prev, { day: key, rank: r }]);
    expect(await L('daily', 'climb3', key)).toEqual([]);
    // Sau mốc leo thêm: ảnh vẫn giữ hạng cũ.
    const v = await L<{ foes: ArenaSeatFoe[] }>('view', 'climb3', 99);
    if (v.foes.length) {
      await L('lock', 'climb3', v.foes[0]!.rank);
      await L('resolve', 'climb3', v.foes[0]!.rank, true, at);
    }
    expect((await L<{ day: string; rank: number }[]>('daily', 'climb3', '')).at(-1)).toEqual({ day: key, rank: r });
    expect((await L<LadderInfo>('info')).snapKey).toBe(key);
    await L('runAlarm');

    const season = arenaSeasonAt(at);
    const r2 = await rankOf('climb4');
    const end = await clock(nextSeasonAt(real) - real + 2000);
    expect(arenaSeasonAt(end)).toBe(season + 1);
    expect(await L('seasonEnd', 'climb4', season)).toEqual({ season, rank: r2 });
    expect(await L('seasonEnd', 'khong-co', season)).toBeNull();
    // Nhiều ngày sau: chỉ tối đa dailyBacklog khóa mới nhất.
    expect((await L<unknown[]>('daily', 'climb4', '')).length).toBeLessThanOrEqual(arenaData.seats.dailyBacklog);
    await clock(0);
  });
});

describe('ladder qua PlayerActor (hook arena)', () => {
  let seq = 0;
  async function getState(name: string): Promise<PlayerState> {
    return ((await (await server.fetch(`/state?name=${name}`)).json()) as { state: PlayerState }).state;
  }
  async function cmd(name: string, c: Command, trust = false) {
    const base = await getState(name);
    const { stateHash } = await import('@nxt/core');
    const req = { cmdId: `ladder-${++seq}`, cmd: c, baseHash: stateHash(base) };
    return (await (await server.fetch(`/cmd?name=${name}&trust=${trust ? 1 : 0}`, { method: 'POST', body: JSON.stringify(req) })).json()) as
      { ok: true; result: { meta?: Record<string, unknown> } } | { ok: false; error: string };
  }
  async function ok(name: string, c: Command, trust = false) {
    const r = await cmd(name, c, trust);
    if (!r.ok) throw new Error(`${c.kind} của ${name}: ${r.error}`);
    return r;
  }
  /** Mở Đấu trường bằng ghi thẳng vào SQLite của DO (qua ải mở khóa). */
  async function open(name: string) {
    const s = await getState(name);
    const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name });
    await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify({ ...s, campaign: { ...s.campaign, cleared: OPEN } }));
    await server.getWorker().evictDurableObject('PLAYER', { name });
  }

  it('mở Đấu trường thì lên ladder sau lệnh kế tiếp; làm mới nhận foes; thắng người thật thì đổi chỗ và báo bên phòng thủ', async () => {
    const A = 'actor-a';
    const B = 'actor-b';
    await open(A);
    await open(B);
    const n = (await L<LadderInfo>('info')).seats;
    await ok(A, { kind: 'daily_reset' });
    await ok(B, { kind: 'daily_reset' });
    const ra = await rankOf(A);
    expect(ra).toBeGreaterThan(SIZE);
    expect(await rankOf(B)).toBe(ra + 1);
    expect((await L<LadderInfo>('info')).seats).toBe(n + 2);

    // B đã từng mở màn Đấu trường (core từ chối arena_defended khi state chưa có hạng nào).
    await ok(B, { kind: 'arena_refresh' });
    await ok(A, { kind: 'arena_refresh' });
    const sa = await getState(A);
    expect(sa.arena.rank).toBe(ra);
    expect(sa.arena.foes!.length).toBe(arenaData.seats.picks);
    // B chiếm ghế ô 0 của A (bằng ladder trực tiếp) rồi A khiêu chiến ô 0: lock trả chủ ghế mới là B.
    const target = sa.arena.foes![0]!.rank;
    await L('lock', B, target);
    expect(await L<LadderResolve>('resolve', B, target, true, Date.now())).toMatchObject({ swapped: true, rank: target });
    const f = await ok(A, { kind: 'arena_fight', slot: 0 });
    expect(f.result.meta).toMatchObject({ slot: 0 });
    expect((await getState(A)).arena.run!.target).toMatchObject({ kind: 'player', playerId: B, rank: target });
    // Test không bật strictBattle nên arena_submit nộp thẳng được.
    await ok(A, { kind: 'arena_submit', win: true });
    expect(await rankOf(A)).toBe(target);
    expect(await rankOf(B)).toBe(ra);
    const a1 = await getState(A);
    expect(a1.arena.rank).toBe(target);
    expect(a1.arena.foes!.every(x => x.rank < target)).toBe(true);
    const b1 = await getState(B);
    expect(b1.arena.defenses?.at(-1)).toMatchObject({ attackerId: A, rank: ra });
    expect(await L<string[]>('check')).toEqual([]);
  });

  it('start_battle và submit_battle: hook chạy lại sim để biết thắng thua thật rồi mới đổi chỗ', async () => {
    const C = 'actor-c';
    await open(C);
    await ok(C, { kind: 'arena_refresh' });
    const { battleInputFor, battleStats, defaultContent } = await import('@nxt/core');
    const { simulateBattle } = await import('@nxt/sim');
    const content = defaultContent();
    let wins = 0;
    for (let i = 0; i < 4; i++) {
      const before = await rankOf(C);
      const s = await getState(C);
      const slot = s.arena.foes!.length - 1;
      const target = s.arena.foes![slot]!.rank;
      await ok(C, { kind: 'start_battle', spec: { mode: 'arena', slot } } as Command);
      const s1 = await getState(C);
      const session = s1.battle.session!;
      const log = simulateBattle(battleInputFor(s1, session, content), content.sim);
      const sub = await ok(C, {
        kind: 'submit_battle', battleId: session.id, inputs: log.inputs,
        summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) }
      } as Command);
      const win = sub.result.meta?.['win'] === true;
      const after = await rankOf(C);
      expect(after).toBe(win ? target : before);
      expect((await getState(C)).arena.rank).toBe(after);
      if (win) wins++;
    }
    // Tóm tắt sai (đảo winner) thì trận bị hủy, không đổi chỗ.
    const before = await rankOf(C);
    const s = await getState(C);
    await ok(C, { kind: 'start_battle', spec: { mode: 'arena', slot: 0 } } as Command);
    const s1 = await getState(C);
    const session = s1.battle.session!;
    const log = simulateBattle(battleInputFor(s1, session, content), content.sim);
    const sub = await ok(C, {
      kind: 'submit_battle', battleId: session.id, inputs: log.inputs, summary: { winner: log.winner === 0 ? 1 : 0, duration: log.duration }
    } as Command);
    expect(sub.result.meta?.['rejected']).toBe(true);
    expect(await rankOf(C)).toBe(before);
    expect(s.arena.foes!.length).toBeGreaterThan(0);
    expect(wins).toBeGreaterThanOrEqual(0);
    expect(await L<string[]>('check')).toEqual([]);
  });

  /** 16 tướng cấp level, đủ xếp ba đội, đứng hạng rank. */
  async function multiPlayer(name: string, rank: number, level: number) {
    await open(name);
    const s = await getState(name);
    const ids = Object.keys(ctx.content.sim.heroes).filter(id => ctx.content.sim.heroes[id]!.rarity).slice(0, 16);
    const heroes = Object.fromEntries(ids.map(id => [id, { ...Object.values(s.heroes)[0]!, level, star: level > 100 ? 10 : 1, equip: [null, null, null, null, null] }]));
    const sql = await server.getWorker().getDurableObjectStorage('PLAYER', { name });
    const lineups = { ...s.lineups, campaign: ids.slice(0, 5).map((heroId, cell) => ({ heroId, cell })) };
    await sql.exec('UPDATE player_state SET json = ? WHERE id = 1', JSON.stringify({ ...s, heroes, lineups, items: { ...s.items, [arenaData.ticket]: 9 } }));
    await server.getWorker().evictDurableObject('PLAYER', { name });
    await ok(name, { kind: 'arena_refresh' });
    await ok(name, { kind: 'dev_set_arena', rank }, true);
    await ok(name, { kind: 'arena_refresh' });
  }
  async function submitRound(name: string) {
    const { battleInputFor, battleStats } = await import('@nxt/core');
    const { simulateBattle } = await import('@nxt/sim');
    const s = await getState(name);
    const session = s.battle.session!;
    const log = simulateBattle(battleInputFor(s, session, ctx.content), ctx.content.sim);
    return ok(name, {
      kind: 'submit_battle', battleId: session.id, inputs: log.inputs,
      summary: { winner: log.winner, duration: log.duration, ...(log.score ? { score: log.score } : {}), ...battleStats(log) }
    } as Command);
  }

  it('Lượt ba đội chỉ đổi chỗ khi thắng hai trận, đội thủ là ba đội đã chụp; bỏ dở thì bên thủ được báo giữ thành công', async () => {
    const E = 'actor-multi-a';
    const F = 'actor-multi-b';
    await multiPlayer(F, 30, 5);
    await multiPlayer(E, 31, 240);
    const se = await getState(E);
    expect(se.arena.foes!.every(f => f.extra?.length === 2)).toBe(true);
    const slot = se.arena.foes!.findIndex(f => f.playerId === F);
    expect(slot).toBe(se.arena.foes!.findIndex(f => f.rank === 30));
    // Bộ đối thủ là ngẫu nhiên theo hạt giống: không thấy F thì đánh ô 0.
    const at = Math.max(0, slot);
    const target = se.arena.foes![at]!;
    const spec = { mode: 'arena', slot: at, multi: true } as const;
    await ok(E, { kind: 'start_battle', spec });
    expect((await getState(E)).battle.multi).toBeTruthy();
    let last = await submitRound(E);
    expect(last.result.meta).toMatchObject({ decided: false, round: 0 });
    expect(await rankOf(E)).toBe(31);
    for (let round = 1; last.result.meta!['decided'] === false; round++) {
      await ok(E, { kind: 'start_battle', spec: { ...spec, round } });
      last = await submitRound(E);
    }
    const won = last.result.meta!['win'] === true;
    expect(await rankOf(E)).toBe(won ? target.rank : 31);
    expect((await getState(E)).arena.rank).toBe(await rankOf(E));

    // F yếu bỏ dở lượt đánh E: E được ghi một lần thủ thành công, hạng không đổi.
    await ok(E, { kind: 'dev_set_arena', rank: 20 }, true);
    await ok(F, { kind: 'dev_set_arena', rank: 21 }, true);
    let fs = -1;
    for (let i = 0; i < 40 && fs < 0; i++) {
      await ok(F, { kind: 'arena_refresh' });
      fs = (await getState(F)).arena.foes!.findIndex(f => f.playerId === E);
    }
    expect(fs).toBeGreaterThanOrEqual(0);
    const before = (await getState(E)).arena;
    await ok(F, { kind: 'start_battle', spec: { mode: 'arena', slot: fs, multi: true } });
    const quit = await ok(F, { kind: 'start_battle', spec: { mode: 'campaign', stage: 1 } });
    expect((quit.result as { forfeit?: unknown }).forfeit).toMatchObject({ mode: 'arena', opponentId: E });
    const after = (await getState(E)).arena;
    expect(after.defenses?.at(-1)).toMatchObject({ attackerId: F, win: true, delta: 0 });
    expect(after.rank).toBe(before.rank);
    expect(await L<string[]>('check')).toEqual([]);
  }, 60_000);

  it('dev_set_arena { rank }: chỉ bản dev, dời ghế thật trên ladder (đổi chỗ với chủ ghế), quá người cuối thì đứng cuối', async () => {
    const D = 'actor-dev';
    await open(D);
    await ok(D, { kind: 'arena_refresh' });
    const start = await rankOf(D);
    expect(start).toBeGreaterThan(SIZE);
    // Không phải bản dev: core từ chối, ghế giữ nguyên.
    expect((await cmd(D, { kind: 'dev_set_arena', rank: 500 })).ok).toBe(false);
    expect(await rankOf(D)).toBe(start);
    await ok(D, { kind: 'dev_set_arena', rank: 500 }, true);
    expect(await rankOf(D)).toBe(500);
    expect((await getState(D)).arena.rank).toBe(500);
    // Bot ghế 500 xuống chỗ cũ của D.
    const row = (await L<ArenaSeatsBoard>('board', D, 0, 0));
    expect(row.me).toMatchObject({ rank: 500, bestRank: 500 });
    const t = await L<{ playerId: string } | null>('team', 'b:500');
    expect(t).not.toBeNull();
    expect((await L<ArenaSeatsBoard>('board', D, 0, 50)).around.find(r => r.rank === 500)).toMatchObject({ playerId: D });
    // Đi xuống cũng được; kỷ lục giữ 500.
    await ok(D, { kind: 'dev_set_arena', rank: 900 }, true);
    expect(await rankOf(D)).toBe(900);
    expect((await L<ArenaSeatsBoard>('board', D, 0, 0)).me.bestRank).toBe(500);
    // Quá người cuối: ghế đứng cuối, state khớp lại ở lệnh arena kế tiếp.
    await ok(D, { kind: 'dev_set_arena', rank: 999_999 }, true);
    const last = (await L<LadderInfo>('info')).seats;
    expect(await rankOf(D)).toBe(last);
    await ok(D, { kind: 'arena_refresh' });
    expect((await getState(D)).arena.rank).toBe(last);
    expect(await L<string[]>('check')).toEqual([]);
  });

  it('lệnh nộp bị từ chối sau khi ladder đã đổi chỗ: ghế, kỷ lục và khóa được hoàn, nộp lại vẫn xét', async () => {
    const E = 'actor-undo';
    await open(E);
    await ok(E, { kind: 'arena_refresh' });
    const before = await rankOf(E);
    const bestBefore = (await L<ArenaSeatsBoard>('board', E, 0, 0)).me.bestRank;
    const s = await getState(E);
    const target = s.arena.foes![0]!.rank;
    await ok(E, { kind: 'arena_fight', slot: 0 });
    // cmdId rỗng: hook prepare đã đổi chỗ rồi core mới từ chối.
    const { stateHash } = await import('@nxt/core');
    const bad = (await (await server.fetch(`/cmd?name=${E}&trust=0`, {
      method: 'POST', body: JSON.stringify({ cmdId: '', cmd: { kind: 'arena_submit', win: true }, baseHash: stateHash(await getState(E)) })
    })).json()) as { ok: boolean };
    expect(bad.ok).toBe(false);
    expect(await rankOf(E)).toBe(before);
    expect((await L<ArenaSeatsBoard>('board', E, 0, 0)).me.bestRank).toBe(bestBefore);
    expect((await getState(E)).arena.run).not.toBeNull();
    expect(await L<string[]>('check')).toEqual([]);
    // Khóa cặp còn nên nộp lại đổi chỗ đúng.
    await ok(E, { kind: 'arena_submit', win: true });
    expect(await rankOf(E)).toBe(target);
    expect((await getState(E)).arena.rank).toBe(target);
  });

  it('unswap: không hoàn khi một trong hai ghế đã bị dời tiếp', async () => {
    await L('join', entry('u1'));
    await L('join', entry('u2'));
    await L('join', entry('u3'));
    const r1 = await rankOf('u1');
    const r3 = await rankOf('u3');
    await L('lock', 'u3', r1);
    const res = await L<LadderResolve>('resolve', 'u3', r1, true, Date.now());
    expect(res).toMatchObject({ swapped: true, rank: r1 });
    expect(res.undo).toBeDefined();
    // u2 đánh bật u3 khỏi ghế r1 trước khi hoàn: không hoàn.
    await L('lock', 'u2', r1);
    await L<LadderResolve>('resolve', 'u2', r1, true, Date.now());
    expect(await L<boolean>('unswap', 'u3', res)).toBe(false);
    expect(await rankOf('u2')).toBe(r1);
    expect(await rankOf('u1')).toBe(r3);
    expect(await L<string[]>('check')).toEqual([]);
  });
});

// Hai cụm

describe('hai cụm không lẫn bậc thang', () => {
  async function LW<T>(world: string, fn: string, ...args: unknown[]): Promise<T> {
    const r = (await (await server.fetch(`/ladder/${fn}?world=${world}`, { method: 'POST', body: JSON.stringify(args) })).json()) as { ok: boolean; value?: T; error?: string };
    if (!r.ok) throw new Error(`${fn}: ${r.error}`);
    return r.value as T;
  }

  it('cụm s1 có 1.000 ghế bot riêng, nhập người cũ từ bảng arena của s1; vào s1 không đổi bậc thang Alpha', async () => {
    const at = Date.now();
    const name = `s1/${boardName('arena', boardPeriod('arena', at))}`;
    await server.fetch(`/board/seed?name=${encodeURIComponent(name)}`, {
      method: 'POST', body: JSON.stringify([{ playerId: 's1old', name: 'Cũ S1', score: 1500, at, power: 500, team: TEAM }])
    });
    const alphaBefore = await L<LadderInfo>('info');
    const s1 = await LW<LadderInfo>('s1', 'info');
    expect(s1).toMatchObject({ size: SIZE, seats: SIZE + 1, players: 1 });
    expect(await LW<string[]>('s1', 'check')).toEqual([]);
    expect((await LW<ArenaSeatsBoard>('s1', 'board', 's1old', 0, 0)).me.rank).toBe(SIZE + 1);
    await LW('s1', 'join', entry('s1new'));
    expect((await LW<LadderInfo>('s1', 'info')).players).toBe(2);
    const alphaAfter = await L<LadderInfo>('info');
    expect(alphaAfter.players).toBe(alphaBefore.players);
    expect(alphaAfter.seats).toBe(alphaBefore.seats);
    expect((await L<ArenaSeatsBoard>('board', 's1new', 0, 0)).me.rank).toBe(0);
  });
});
