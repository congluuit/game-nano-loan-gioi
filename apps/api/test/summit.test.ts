// Giải Đỉnh Cao. Phần thuần: id trận, khóa tuần, chạy trận tất định theo salt và dừng chung kết khi đủ
// ván thắng, số xu người ảo đặt. Phần worker (summit-worker.ts, createTestHarness): SummitActor thật, ArenaLadder thật, PlayerActor
// thật kèm hook, chat giả, D1 thật; giờ mọi DO dời về sáng thứ Hai tuần sau (DEV_NOW_OFFSET_MS) để mọi trận còn ở tương lai:
// chốt đủ 64 người thật từ bậc thang (đi xuống dưới hạng 1.000), bảng và trận vòng bảng, dự đoán qua lệnh summit_predict (trừ xu,
// đặt hai lần bị từ chối, trận không có, hết giờ nhận theo predictUntil, đặt trễ sau khi đánh), vòng bảng xong trả thưởng dự đoán
// đúng một lần, cây loại trực tiếp đúng cặp, chung kết nhiều ván, nhà vô địch, thư thưởng vòng theo vòng xa nhất (vô địch có khung),
// tin Hệ Thống, xem lại trận chạy lại ra đúng người thắng, chạy lại cùng salt ra cùng kết quả, nhảy lùi bị chặn, thiếu người thì bot
// ghế top bù (bậc thang trả top người thật bằng một RPC topPlayers), không được đoán trận của chính mình, hai cụm (X-World w2)
// mỗi cụm một bậc thang và một giải không lẫn người, nhảy giai đoạn bị chặn ở production, người ảo dự đoán theo lịch.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { defaultContent, stateHash, SUMMIT_OWN_MATCH_ERROR } from '@nxt/core';
import type { CmdResponse, Command, PlayerState, StateResponse, SummitBracket, SummitMatchReplay, SummitPrediction, SummitStatus } from '@nxt/core';
import { arenaBotTeam, petData, petLevelCap, summitData, summitGameResult, summitGameSides, summitReward, summitReached, summitSchedule, summitWeekOf } from '@nxt/data';
import { Rng, simulateBattle, teamPower } from '@nxt/sim';
import type { PetInput } from '@nxt/sim';
import { playMatch } from '../src/summit/plan';
import { addDays, isMatchId, isWeek } from '../src/summit/schedule';
import { virtualStake } from '../src/virtual/summit';
import type { SummitInfo } from '../src/objects/SummitActor';

const content = defaultContent();
const PET: PetInput = { petId: petData.order[0]!, level: 40, star: 2 };
const team = (i: number, power: number) => arenaBotTeam(new Rng(1000 + i), power, 60, 5);

describe('Giải Đỉnh Cao (thuần)', () => {
  it('id trận theo data, khóa tuần là thứ Hai', () => {
    expect(['A1-1', 'P3-2', 'top32-16', 'top16-1', 'quarter-4', 'semi-2', 'final-1'].every(isMatchId)).toBe(true);
    expect(['', 'Q1-1', 'A1', 'top64-1', 'final', '2026-11-09~0~A1-1', 'semi-x'].some(isMatchId)).toBe(false);
    expect(isWeek('2026-11-09')).toBe(true);
    expect(isWeek('2026-11-10')).toBe(false);
    expect(isWeek('2026-02-30')).toBe(false);
    expect(isWeek('09-11-2026')).toBe(false);
  });

  it('trận tất định theo salt, chung kết dừng khi một bên đủ 2 ván', () => {
    const t = [team(1, 90_000), team(2, 95_000)];
    const m = { id: 'final-1', stage: 'final' as const, a: 0, b: 1 };
    const run = (salt: string) => playMatch(content.sim, '2026-11-09', salt, m, s => t[s]!);
    const x = run('muoi');
    const y = run('muoi');
    expect(y.winner).toBe(x.winner);
    expect(y.wins).toEqual(x.wins);
    expect(y.games.map(g => g.input.seed)).toEqual(x.games.map(g => g.input.seed));
    expect(Math.max(...x.wins)).toBe(2);
    expect(x.games.length).toBe(x.wins[0] + x.wins[1]);
    expect(x.games.length).toBeLessThanOrEqual(summitData.finalBestOf);
    const g = playMatch(content.sim, '2026-11-09', 'muoi', { id: 'A1-1', stage: 'group', a: 0, b: 1 }, s => t[s]!);
    expect(g.games).toHaveLength(1);
    expect(run('khac').games[0]!.input.seed).not.toBe(x.games[0]!.input.seed);
  });

  it('Linh Thú của entrant vào đúng bên mỗi ván (đổi bên theo ván), hỏng thì bỏ; không có thì đầu vào như cũ', () => {
    const t = [team(1, 90_000), team(2, 95_000)];
    const m = { id: 'final-1', stage: 'final' as const, a: 0, b: 1 };
    const pet: PetInput = { petId: petData.order[0]!, level: 40, star: 2 };
    const plain = playMatch(content.sim, '2026-11-09', 'muoi', m, s => t[s]!);
    expect(playMatch(content.sim, '2026-11-09', 'muoi', m, s => t[s]!, () => undefined)).toEqual(plain);
    expect(plain.games.every(g => !('pet' in g.input.left) && !('pet' in g.input.right))).toBe(true);
    // Hạt giống 1 mang Linh Thú, hạt giống 0 mang Linh Thú hỏng (bỏ).
    const pets: Record<number, unknown> = { 0: { petId: 'khong_co', level: 1, star: 1 }, 1: { ...pet, level: 9999 } };
    const r = playMatch(content.sim, '2026-11-09', 'muoi', m, s => t[s]!, s => pets[s] as PetInput);
    const clean = { ...pet, level: petLevelCap(pet.star) };
    r.games.forEach((g, i) => {
      const { left, right } = summitGameSides(m, i);
      expect(left === 1 ? g.input.left.pet : g.input.right.pet).toEqual(clean);
      expect('pet' in (left === 0 ? g.input.left : g.input.right)).toBe(false);
      // Xem lại: chạy lại đầu vào đã lưu ra đúng người thắng.
      expect(summitGameResult(m, i, simulateBattle(g.input, content.sim)).winner).toBe(g.result.winner);
      expect(right === 1 || left === 1).toBe(true);
    });
    expect(playMatch(content.sim, '2026-11-09', 'muoi', m, s => t[s]!, s => pets[s] as PetInput)).toEqual(r);
  });

  it('người ảo đặt xu trong [min, max], không quá xu đang có', () => {
    const { min, max } = summitData.predict;
    expect(virtualStake(min - 1)).toBeNull();
    expect(virtualStake(min, () => 0.99)).toBe(min);
    expect(virtualStake(1000, () => 0)).toBe(min);
    expect(virtualStake(1000, () => 0.999)).toBe(max);
    expect(virtualStake(min + 5, () => 0.999)).toBe(min + 5);
  });
});

// Worker

const HOUR = 3_600_000;
/** Tuần sau, thứ Hai 10:00 giờ Việt Nam: mọi trận của tuần còn ở tương lai. */
const WEEK = addDays(summitWeekOf(Date.now()), 7);
const TARGET = Date.parse(`${WEEK}T00:00:00Z`) + (10 - 7) * HOUR;
const OFFSET = TARGET - Date.now();

let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-summit-test',
        main: './test/summit-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'GUILD', class_name: 'GuildTest' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' },
            { name: 'LADDER', class_name: 'ArenaLadder' }, { name: 'SUMMIT', class_name: 'SummitActorTest' },
            { name: 'WORLD_CHAT', class_name: 'WorldChatTest' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'GuildTest', 'WorldBoss', 'SeasonLeaderboard', 'ArenaLadder', 'SummitActorTest', 'WorldChatTest'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-summit-test', database_id: 'nxt-summit-test', migrations_dir: 'migrations' }],
        vars: { ENV_NAME: 'dev', DEV_NOW_OFFSET_MS: String(OFFSET) }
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

const summit = <T>(fn: string, ...args: unknown[]) => rpc<T>(`/summit/${fn}?week=${WEEK}`, ...args);
const ladder = <T>(fn: string, ...args: unknown[]) => rpc<T>(`/ladder/${fn}`, ...args);
const state = async (name: string): Promise<PlayerState> => (await get<StateResponse>(`/state?name=${name}`)).body.state;

let seq = 0;
async function cmd(name: string, c: Command): Promise<CmdResponse> {
  const base = await state(name);
  return (await post<CmdResponse>(`/cmd?name=${name}`, { cmdId: `sm-${++seq}`, cmd: c, baseHash: stateHash(base) })).body;
}

const api = {
  status: (p: string) => get<SummitStatus & { error?: string }>('/route/v1/summit', { 'X-Player': p }),
  bracket: (p: string, week = '') => get<SummitBracket & { error?: string }>(`/route/v1/summit/bracket${week ? `?week=${week}` : ''}`, { 'X-Player': p }),
  match: (p: string, id: string) => get<SummitMatchReplay & { error?: string }>(`/route/v1/summit/match/${id}`, { 'X-Player': p }),
  preds: (p: string) => get<SummitPrediction[]>('/route/v1/summit/predictions', { 'X-Player': p }),
  dev: (p: string, phase: string, env = '') => post<SummitStatus & { error?: string }>(`/route/v1/summit/dev/phase${env ? `?env=${env}` : ''}`, { phase }, { 'X-Player': p })
};

const XU = summitData.predict.currency;
const coins = async (name: string) => (await state(name)).items[XU] ?? 0;
const summitMails = async (name: string) => (await state(name)).mail.inbox.filter(m => m.source === 'summit');

/** Người dự đoán: qua ải 100 (mở Giải Đỉnh Cao), có xu. */
async function predictor(name: string, xu = 300): Promise<void> {
  for (const c of [{ kind: 'dev_set_cleared', stage: 100 }, { kind: 'dev_grant', reward: [{ item: XU, qty: xu }] }] as Command[]) {
    const r = await cmd(name, c);
    if (!r.ok) throw new Error(`${c.kind} ${name}: ${r.error}`);
  }
}

const N = 70;
const realId = (i: number) => `r${i}`;
let winners0: Array<[string, number | null]> = [];

describe('Giải Đỉnh Cao trên DO (một tuần)', () => {
  it('chốt đủ 64 người thật theo hạng bậc thang, chia 16 bảng, dựng 96 trận vòng bảng', async () => {
    for (let i = 0; i < N; i++) {
      const t = team(i, 60_000 + ((i * 7919) % 50) * 3_000);
      // Người hạng đầu mang Linh Thú đã chụp trên bậc thang.
      const pet = i === 0 ? { pet: PET } : {};
      const r = await ladder<{ rank: number }>('join', { playerId: realId(i), name: `Người ${i}`, power: Math.round(teamPower(t, content.sim)), team: t, ...pet });
      expect(r.rank).toBe(1001 + i);
    }
    const st0 = await api.status('r0');
    expect(st0.status).toBe(200);
    expect(st0.body.week).toBe(WEEK);
    expect(st0.body.phase).toBe('idle');
    expect(st0.body.entrant).toBe(false);
    const dev = await api.dev('r0', 'locked');
    expect(dev.status).toBe(200);
    expect(dev.body.phase).toBe('locked');
    expect(dev.body.entrant).toBe(true);
    expect(dev.body.reached).toBe('group');
    const info = await summit<SummitInfo>('info', WEEK);
    expect(info).toMatchObject({ entrants: 64, bots: 0, matches: 96, played: 0 });
    const b = (await api.bracket('r0')).body;
    expect(b.entrants.map(e => e.playerId)).toEqual(Array.from({ length: 64 }, (_, i) => realId(i)));
    expect(b.entrants.map(e => e.seed)).toEqual(Array.from({ length: 64 }, (_, i) => i));
    expect(b.entrants.every(e => e.team.length > 0 && e.power > 0 && !e.bot)).toBe(true);
    expect(b.entrants[0]!.pet).toEqual(PET);
    expect(b.entrants.slice(1).every(e => !('pet' in e))).toBe(true);
    expect(b.groups).toHaveLength(16);
    expect(b.groups.flatMap(g => g.members).sort((x, y) => x - y)).toEqual(Array.from({ length: 64 }, (_, i) => i));
    expect(b.groups[0]!.members).toEqual([0, 31, 32, 63]);
    expect(b.matches.filter(m => m.stage === 'group')).toHaveLength(96);
    const a11 = b.matches.find(m => m.id === 'A1-1')!;
    expect(a11).toMatchObject({ a: 0, b: 63, winner: null });
    expect(a11.predictUntil).toBe(a11.at - summitData.predict.closeMinutes * 60_000);
    expect(b.champion).toBeNull();
    expect((await api.dev('r0', 'locked')).status).toBe(200);
    expect((await summit<SummitInfo>('info', WEEK)).entrants).toBe(64);
  }, 120_000);

  it('dự đoán: trừ xu, mỗi trận một lần, trận không có, hết giờ nhận theo predictUntil', async () => {
    await predictor('p1');
    await predictor('p2');
    const before = await coins('p1');
    const r1 = await cmd('p1', { kind: 'summit_predict', matchId: 'A1-1', pick: 0, amount: 50 });
    expect(r1.ok).toBe(true);
    expect(await coins('p1')).toBe(before - 50);
    const again = await cmd('p1', { kind: 'summit_predict', matchId: 'A1-1', pick: 1, amount: 20 });
    expect(again.ok).toBe(false);
    expect(await coins('p1')).toBe(before - 50);
    expect((await cmd('p2', { kind: 'summit_predict', matchId: 'A1-1', pick: 1, amount: 40 })).ok).toBe(true);
    const none = await cmd('p2', { kind: 'summit_predict', matchId: 'P3-9', pick: 1, amount: 40 });
    expect(none.ok).toBe(false);
    const p1 = (await api.preds('p1')).body;
    expect(p1).toEqual([expect.objectContaining({ matchId: 'A1-1', pick: 0, amount: 50, correct: null, payout: 0 })]);
    const m = (await api.bracket('p1')).body.matches.find(x => x.id === 'A1-1')!;
    expect(await summit('checkAt', WEEK, 'p3', 'A1-1', m.predictUntil - 1)).toEqual({ id: 'A1-1', open: true, placed: false });
    expect(await summit('checkAt', WEEK, 'p3', 'A1-1', m.predictUntil)).toEqual({ id: 'A1-1', open: false, placed: false });
    const late = await summit<{ ok: boolean; error?: string }>('predict', WEEK, { playerId: 'p3', matchId: 'A1-1', pick: 0, amount: 30, at: m.predictUntil });
    expect(late.ok).toBe(false);
    expect((await api.match('p1', 'A1-1')).status).toBe(409);
    expect((await api.match('p1', 'B9-9')).status).toBe(404);
    expect((await api.match('p1', 'x')).status).toBe(400);
  }, 60_000);

  it('vòng bảng: xếp hạng, cây vòng 32 đúng cặp, trả thưởng dự đoán đúng một lần, đặt trễ bị từ chối', async () => {
    const dev = await api.dev('r0', 'groups');
    expect(dev.status).toBe(200);
    expect(dev.body.phase).toBe('groups');
    const b = (await api.bracket('r0')).body;
    expect(dev.body.nextAt).toBe(b.matches.find(m => m.id === 'top32-1')!.at);
    expect(b.matches.filter(m => m.stage === 'group').every(m => m.winner !== null)).toBe(true);
    for (const g of b.groups) expect(g.standings.reduce((s, x) => s + x.wins, 0)).toBe(6);
    const top32 = b.matches.filter(m => m.stage === 'top32');
    expect(top32).toHaveLength(16);
    expect(top32.every(m => m.winner === null)).toBe(true);
    const first = (g: number, k: number) => b.groups[g]!.standings[k]!.seed;
    const t1 = top32.find(m => m.id === 'top32-1')!;
    expect([t1.a, t1.b]).toEqual([Math.min(first(0, 0), first(1, 1)), Math.max(first(0, 0), first(1, 1))]);
    const t9 = top32.find(m => m.id === 'top32-9')!;
    expect(new Set([t9.a, t9.b])).toEqual(new Set([first(1, 0), first(0, 1)]));
    const a11 = b.matches.find(m => m.id === 'A1-1')!;
    const side = a11.winner === a11.a ? 0 : 1;
    const [right, wrong] = side === 0 ? ['p1', 'p2'] : ['p2', 'p1'];
    const amount = side === 0 ? 50 : 40;
    const pr = (await api.preds(right)).body[0]!;
    expect(pr).toMatchObject({ correct: true, payout: amount * summitData.predict.payout });
    expect((await api.preds(wrong)).body[0]).toMatchObject({ correct: false, payout: 0 });
    const mails = await summitMails(right);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.reward).toEqual([{ item: XU, qty: amount * summitData.predict.payout }]);
    expect(await summitMails(wrong)).toHaveLength(0);
    await summit('runAlarm');
    expect((await api.dev('r0', 'groups')).status).toBe(200);
    expect(await summitMails(right)).toHaveLength(1);
    await predictor('p3');
    const late = await cmd('p3', { kind: 'summit_predict', matchId: 'A1-1', pick: 0, amount: 20 });
    expect(late.ok).toBe(false);
    expect((await cmd('p3', { kind: 'summit_predict', matchId: 'top32-1', pick: 1, amount: 30 })).ok).toBe(true);
    const rep = (await api.match('r0', 'A1-1')).body;
    expect(rep.match.winner).toBe(a11.winner);
    expect(rep.games).toHaveLength(1);
    const log = simulateBattle(rep.games[0]!.input, content.sim);
    expect(summitGameResult(a11, 0, log).winner).toBe(rep.games[0]!.winner);
  }, 120_000);

  it('loại trực tiếp, chung kết nhiều ván, nhà vô địch, thư thưởng vòng, tin Hệ Thống', async () => {
    const k = await api.dev('r0', 'knockout');
    expect(k.status).toBe(200);
    expect(k.body.phase).toBe('knockout');
    let b = (await api.bracket('r0')).body;
    for (const st of ['top32', 'top16', 'quarter'] as const) expect(b.matches.filter(m => m.stage === st).every(m => m.winner !== null)).toBe(true);
    expect(b.matches.filter(m => m.stage === 'top16')).toHaveLength(8);
    expect(b.matches.filter(m => m.stage === 'quarter')).toHaveLength(4);
    expect(b.matches.filter(m => m.stage === 'semi').map(m => m.winner)).toEqual([null, null]);
    const t32 = b.matches.find(m => m.id === 'top32-1')!;
    expect((await api.preds('p3')).body[0]).toMatchObject({ matchId: 'top32-1', correct: t32.winner === t32.b });
    expect((await api.dev('r0', 'groups')).status).toBe(409);
    // Trận vòng bảng của hạt giống 0 (mang Linh Thú): xem lại có pet đúng bên, chạy lại ra đúng người thắng; bên kia không có.
    const g0 = b.matches.find(m => m.stage === 'group' && (m.a === 0 || m.b === 0) && m.winner !== null)!;
    const rp = (await api.match('r0', g0.id)).body;
    rp.games.forEach((g, i) => {
      const { left } = summitGameSides(g0, i);
      expect((left === 0 ? g.input.left : g.input.right).pet).toEqual(PET);
      expect('pet' in (left === 0 ? g.input.right : g.input.left)).toBe(false);
      expect(summitGameResult(g0, i, simulateBattle(g.input, content.sim)).winner).toBe(g.winner);
    });
    const f = await api.dev('r0', 'final');
    expect(f.status).toBe(200);
    expect(f.body.phase).toBe('done');
    expect(f.body.nextAt).toBe(summitSchedule(WEEK).endAt);
    b = (await api.bracket('r0')).body;
    const fin = b.matches.find(m => m.stage === 'final')!;
    expect(fin.id).toBe('final-1');
    expect(b.champion).toBe(fin.winner);
    expect(Math.max(...fin.wins!)).toBe(2);
    expect((await api.match('r0', 'final-1')).body.games).toHaveLength(fin.wins![0] + fin.wins![1]);
    const champ = b.entrants[b.champion!]!;
    expect(f.body.champion).toMatchObject({ name: champ.name, playerId: champ.playerId });
    for (const e of [champ, b.entrants.find(x => summitReached(x.seed, b.matches) === 'group')!]) {
      const stage = summitReached(e.seed, b.matches);
      const mails = (await summitMails(e.playerId!)).filter(m => m.title.startsWith('Giải Đỉnh Cao tuần'));
      expect(mails).toHaveLength(1);
      expect(mails[0]!.reward).toEqual(summitReward(stage));
    }
    expect(summitReward('champion').some(r => r.item === 'khung_vodich')).toBe(true);
    const info = await summit<SummitInfo>('info', WEEK);
    expect(info).toMatchObject({ played: info.matches, mails: 0, announced: true });
    const ev = await rpc<Array<{ kind: string; name: string }>>('/chat/events');
    expect(ev.filter(x => x.kind === 'summit_champion')).toEqual([expect.objectContaining({ name: champ.name })]);
    winners0 = b.matches.map(m => [m.id, m.winner]);
    await summit('runAlarm');
    expect((await rpc<unknown[]>('/chat/events')).length).toBe(ev.length);
  }, 180_000);

  it('chạy lại cùng salt và cùng người ra cùng kết quả (thế hệ mới, thư mới)', async () => {
    expect((await api.dev('r0', 'idle')).body.phase).toBe('idle');
    const info = await summit<SummitInfo>('info', WEEK);
    expect(info).toMatchObject({ gen: 1, entrants: 0, matches: 0 });
    const f = await api.dev('r0', 'final');
    expect(f.status).toBe(200);
    const b = (await api.bracket('r0')).body;
    expect(b.matches.map(m => [m.id, m.winner])).toEqual(winners0);
    const champ = b.entrants[b.champion!]!;
    expect((await summitMails(champ.playerId!)).filter(m => m.title.startsWith('Giải Đỉnh Cao tuần'))).toHaveLength(2);
  }, 180_000);

  it('thiếu người thì bot ghế top bù', async () => {
    expect((await api.dev('r0', 'idle')).status).toBe(200);
    const gone = await ladder<number>('remove', Array.from({ length: N - 4 }, (_, i) => realId(i + 4)));
    expect(gone).toBe(N - 4);
    expect((await api.dev('r0', 'locked')).status).toBe(200);
    const b = (await api.bracket('r0')).body;
    expect(b.entrants).toHaveLength(64);
    // Người dự đoán p1, p2, p3 qua ải 100 nên hook Đấu trường đã cho họ ghế (sau r0 tới r3).
    const real = (await ladder<{ players: number }>('info')).players;
    expect(real).toBe(7);
    const bots = b.entrants.filter(e => e.bot);
    expect(bots).toHaveLength(64 - real);
    expect(bots.every(e => !e.playerId && e.team.length > 0)).toBe(true);
    expect(bots.map(e => e.arenaRank)).toEqual(Array.from({ length: 64 - real }, (_, i) => i + 1));
    expect(b.entrants.slice(64 - real, 64 - real + 4).map(e => e.playerId)).toEqual(['r0', 'r1', 'r2', 'r3']);
    expect(b.entrants.slice(64 - real).every(e => !e.bot && e.playerId)).toBe(true);
    expect(b.entrants.map(e => e.seed)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  }, 120_000);

  it('không được đoán trận của chính mình (lời báo riêng, không trừ xu); trận người khác thì được', async () => {
    // Sau lượt chốt trên: p1 (người dự đoán, có ghế Đấu trường) đã vào giải.
    const b = (await api.bracket('p1')).body;
    const me = b.entrants.find(e => e.playerId === 'p1')!;
    expect(me).toBeDefined();
    const now = TARGET + 3_600_000;
    const own = b.matches.find(m => (m.a === me.seed || m.b === me.seed) && m.winner === null && m.predictUntil > now)!;
    expect(own).toBeDefined();
    const other = b.matches.find(m => m.a !== me.seed && m.b !== me.seed && m.id !== 'A1-1' && m.winner === null && m.predictUntil > now)!;
    const before = await coins('p1');
    const bad = await cmd('p1', { kind: 'summit_predict', matchId: own.id, pick: 0, amount: 20 });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.error).toContain(SUMMIT_OWN_MATCH_ERROR);
    expect(await coins('p1')).toBe(before);
    expect(await summit('checkAt', WEEK, 'p1', own.id, now)).toEqual({ id: own.id, open: false, placed: false, own: true });
    const good = await cmd('p1', { kind: 'summit_predict', matchId: other.id, pick: 1, amount: 20 });
    expect(good.ok).toBe(true);
    expect(await coins('p1')).toBe(before - 20);
  }, 60_000);

  it('hai cụm: giải cụm w2 chỉ lấy người trên bậc thang của w2, hai giải không lẫn người', async () => {
    const W = 'w2';
    const at = (p: string): Record<string, string> => ({ 'X-Player': p, 'X-World': W });
    const ids = ['w2-0', 'w2-1', 'w2-2'];
    for (const [i, id] of ids.entries()) {
      const t = team(200 + i, 70_000);
      const r = await rpc<{ rank: number }>(`/ladder/join?world=${W}`, { playerId: id, name: `Cụm hai ${i}`, power: Math.round(teamPower(t, content.sim)), team: t });
      expect(r.rank).toBe(1001 + i);
    }
    // Bậc thang w2 dựng 1.000 ghế bot riêng; người của Alpha không có ở đó.
    expect(await rpc<{ players: number }>(`/ladder/info?world=${W}`)).toMatchObject({ players: 3 });
    expect((await post<SummitStatus & { error?: string }>('/route/v1/summit/dev/phase', { phase: 'locked' }, at('w2-0'))).status).toBe(200);
    const w = (await get<SummitBracket>('/route/v1/summit/bracket', at('w2-0'))).body;
    expect(w.entrants).toHaveLength(64);
    expect(w.entrants.filter(e => !e.bot).map(e => e.playerId).sort()).toEqual(ids);
    expect(w.entrants.filter(e => e.bot).map(e => e.arenaRank)).toEqual(Array.from({ length: 61 }, (_, i) => i + 1));
    expect((await get<SummitStatus>('/route/v1/summit', at('w2-0'))).body.entrant).toBe(true);
    // Người Alpha hỏi giải ở cụm w2: không có tên; giải Alpha không có người w2.
    expect((await get<SummitStatus>('/route/v1/summit', at('r0'))).body.entrant).toBe(false);
    const a = (await api.bracket('r0')).body;
    expect(a.entrants.some(e => e.playerId?.startsWith('w2-'))).toBe(false);
    expect(a.entrants.filter(e => !e.bot).map(e => e.playerId)).toEqual(expect.arrayContaining(['r0', 'r1', 'r2', 'r3']));
    expect(await rpc<SummitInfo>(`/summit/info?week=${WEEK}&world=${W}`, WEEK)).toMatchObject({ entrants: 64, bots: 61 });
  }, 120_000);

  it('người ảo dự đoán theo lịch', async () => {
    await predictor('ao-v1');
    await post('/db', { sql: "INSERT INTO virtual_players (id, name, batch, day, created_at) VALUES ('ao-v1', 'Ảo 1', 't', 30, 1)" });
    const r = (await post<{ predicts: number; failed: unknown[] }>('/vtick', {})).body;
    expect(r).toMatchObject({ predicts: 1, failed: [] });
    expect(await summit<SummitPrediction[]>('predictions', WEEK, 'ao-v1')).toHaveLength(1);
  }, 60_000);

  it('route: tuần sai 400, nhảy giai đoạn bị chặn ở production, giai đoạn sai 400', async () => {
    expect((await api.bracket('r0', '2026-11-10')).status).toBe(400);
    expect((await api.bracket('r0', addDays(WEEK, 7))).status).toBe(400);
    const old = await api.bracket('r0', addDays(WEEK, -7));
    expect(old.status).toBe(200);
    expect(old.body).toMatchObject({ entrants: [], matches: [], champion: null });
    const prod = await api.dev('r0', 'final', 'production');
    expect(prod.status).toBe(403);
    expect((await summit<SummitInfo>('info', WEEK)).played).toBe(0);
    expect((await api.dev('r0', 'nope')).status).toBe(400);
    expect((await api.dev('r0', 'final', 'staging')).status).toBe(200);
  }, 180_000);
});
