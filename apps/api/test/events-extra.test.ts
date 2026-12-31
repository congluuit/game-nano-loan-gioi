// Đua Top và Boss Sự Kiện trong workerd thật qua createTestHarness, D1 đủ migration (0023).
// Sự kiện thử dựng trong events-extra-worker.ts (tb_live, tb_done có board; tboss có boss máu 1000).
// Kiểm: hook ghi điểm khi points đổi (không đổi thì không ghi), bảng theo cụm, route bảng; chốt lượt đã hết một lần, thư đúng người
// đúng bậc, lượt đang chạy không chốt; máu chung cộng dồn, kẹp hpMax, pct đúng, fighters; prepare điền ctx.ext.eventBoss cho đánh
// nhận mốc; route boss. Máu chung theo điểm (tpts), không cộng đôi, cleared, shared.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import type { Command, EventBossState, PlayerState, ServerExt, StateResponse } from '@nxt/core';
import type { EventBoardResponse, EventBoardsReport } from '../src/events/board';
import { eventBoardReward } from '../src/events/board';
import { bossHpScale, bossPctOf } from '../src/events/boss';
import { claimRunOf } from '../src/objects/hooks/events';

let server: TestHarness;
interface Run { run: string; startAt: number; endAt: number }
let runs: { live: Run; done: Run; boss: Run; pts: Run };

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-events-extra-test',
        main: './test/events-extra-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: {
          bindings: [{ name: 'PLAYER', class_name: 'PlayerActor' }, { name: 'BOARD', class_name: 'SeasonLeaderboard' }]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'SeasonLeaderboard'] }],
        d1_databases: [{ binding: 'DB', database_name: 'nxt-events-extra-test', database_id: 'nxt-events-extra-test', migrations_dir: 'migrations' }],
        kv_namespaces: [{ binding: 'CONTENT', id: 'nxt-events-extra-test-kv' }]
      }
    }]
  });
  await server.listen();
  await server.getWorker().applyD1Migrations('DB');
  runs = await get('/test/runs');
}, 60_000);

afterAll(async () => { await server?.close(); });

async function get<T>(path: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await server.fetch(path, { headers });
  expect(res.status).toBe(200);
  return (await res.json()) as T;
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  const res = await server.fetch(path, { method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  expect(res.status).toBe(200);
  return (await res.json()) as T;
}

const state = async (name: string) => (await get<StateResponse>(`/state?name=${name}`)).state;

/** State có tiến độ sự kiện event ở lượt run với points điểm. */
const withPoints = (s: PlayerState, event: string, run: string, points: number): PlayerState => ({
  ...s, events: { ...s.events, [event]: { run, points, claimed: [], login: 0, loginDay: '', bought: {} } }
});

const NOOP: Command = { kind: 'event_login', event: 'x' } as Command;

/** Gửi điểm qua hook publish như sau một lệnh làm đổi points từ before sang after. */
async function score(playerId: string, event: string, run: string, from: number, to: number, now: number, world = '') {
  const s = await state(playerId);
  await post('/hook/publish', { playerId, now, cmd: NOOP, before: withPoints(s, event, run, from), after: withPoints(s, event, run, to), world });
}

const mails = (s: PlayerState, mailId: string) => s.mail.delivered.filter(x => x === `srv:${mailId}`).length;

describe('hàm thuần', () => {
  it('thưởng theo bậc upTo, pct, hệ số máu, lượt nhận mốc', () => {
    const def = { id: 'x', kind: 'points', board: { rewards: [{ upTo: 10, reward: [{ item: 'vang', qty: 1 }] }, { upTo: 1, reward: [{ item: 'vang', qty: 9 }] }] } } as const;
    expect(eventBoardReward(def as never, 1)).toEqual([{ item: 'vang', qty: 9 }]);
    expect(eventBoardReward(def as never, 10)).toEqual([{ item: 'vang', qty: 1 }]);
    expect(eventBoardReward(def as never, 11)).toEqual([]);
    expect(eventBoardReward(def as never, 0)).toEqual([]);
    expect(bossPctOf(0, 1000)).toBe(0);
    expect(bossPctOf(299, 1000)).toBe(29);
    expect(bossPctOf(1000, 1000)).toBe(100);
    expect(bossPctOf(5000, 1000)).toBe(100);
    expect(bossHpScale(null)).toBe(1);
    expect(bossHpScale(0)).toBe(0.1);
    expect(bossHpScale(2)).toBe(0.1);
    expect(bossHpScale(5)).toBe(0.25);
    expect(bossHpScale(20)).toBe(1);
    expect(bossHpScale(60)).toBe(3);
    expect(bossHpScale(1e9)).toBe(50);
    const s = {
      events: {
        e: { run: 'e@2027-01-02', points: 0, claimed: [], login: 0, loginDay: '', bought: {}, boss: { day: '', fights: 1, best: 5, claimed: [0] } },
        'e~prev': { run: 'e@2026-12-26', points: 0, claimed: [], login: 0, loginDay: '', bought: {}, boss: { day: '', fights: 1, best: 5, claimed: [] } }
      }
    } as unknown as PlayerState;
    expect(claimRunOf(s, 'e', 1)).toBe('e@2027-01-02');
    expect(claimRunOf(s, 'e', 0)).toBe('e@2026-12-26');
    expect(claimRunOf(s, 'khac', 0)).toBeNull();
  });
});

describe('Đua Top', () => {
  it('ghi điểm khi điểm đổi, route trả top và hạng của tôi theo cụm', async () => {
    const { live } = runs;
    const now = Date.now();
    await score('ev-a', 'tb_live', live.run, 0, 50, now);
    await score('ev-b', 'tb_live', live.run, 0, 80, now);
    await score('ev-a', 'tb_live', live.run, 50, 120, now + 1);
    // Điểm không đổi: không gửi (bảng vẫn hai người, điểm giữ).
    await score('ev-c', 'tb_live', live.run, 30, 30, now);
    // Cụm khác bảng riêng.
    await score('ev-d', 'tb_live', live.run, 0, 999, now, 's1');

    const v = await get<EventBoardResponse>('/route/events/board/tb_live', { 'X-Player': 'ev-b' });
    expect(v.run).toBe(live.run);
    expect(v.board).toBe(`ev:tb_live@${live.run.split('@')[1]}`);
    expect(v.top.map(e => [e.rank, e.playerId, e.score])).toEqual([[1, 'ev-a', 120], [2, 'ev-b', 80]]);
    expect(v.me).toMatchObject({ rank: 2, playerId: 'ev-b', score: 80 });
    expect(v.endsAt).toBe(live.endAt);
    expect(v.closed).toBe(false);
    expect(v.count).toBe(2);

    const s1 = await get<EventBoardResponse>('/route/events/board/tb_live', { 'X-Player': 'ev-d', 'X-World': 's1' });
    expect(s1.top.map(e => e.playerId)).toEqual(['ev-d']);

    // Sự kiện không có board, hay run lạ: 404.
    expect((await server.fetch('/route/events/board/tboss')).status).toBe(404);
    expect((await server.fetch(`/route/events/board/tb_live?run=tb_live@2000-01-01`)).status).toBe(404);
  });

  it('lượt đã hết: hook không ghi; chốt một lần, thư đúng người đúng bậc, lượt đang chạy không chốt', async () => {
    const { done, live } = runs;
    const inRun = done.startAt + 3_600_000;
    await score('evd-1', 'tb_done', done.run, 0, 300, inRun);
    await score('evd-2', 'tb_done', done.run, 0, 200, inRun + 1);
    await score('evd-3', 'tb_done', done.run, 0, 100, inRun + 2);
    // Gửi sau khi lượt hết thì không vào bảng.
    await score('evd-4', 'tb_done', done.run, 0, 9999, done.endAt + 1);

    const now = Date.now();
    const rep = await post<EventBoardsReport>(`/test/settle?now=${now}&world=`);
    expect(rep.failed).toEqual([]);
    const mine = rep.done.find(d => d.run === done.run);
    expect(mine).toMatchObject({ event: 'tb_done', count: 3, sent: 2, dup: 0, skipped: false });
    expect(rep.done.some(d => d.run === live.run)).toBe(false);

    const mailId = `board:ev:tb_done@${done.run.split('@')[1]}`;
    const s1 = await state('evd-1');
    expect(mails(s1, mailId)).toBe(1);
    const m1 = s1.mail.inbox.find(m => m.source === 'event');
    expect(m1?.reward).toEqual([{ item: 'vang', qty: 500 }]);
    expect(m1?.title).toContain('hạng 1');
    const s2 = await state('evd-2');
    expect(s2.mail.inbox.find(m => m.source === 'event')?.reward).toEqual([{ item: 'vang', qty: 200 }]);
    expect(mails(await state('evd-3'), mailId)).toBe(0);
    expect(mails(await state('evd-4'), mailId)).toBe(0);

    // Gọi lại: bỏ qua, không gửi thêm.
    const again = await post<EventBoardsReport>(`/test/settle?now=${now + 60_000}&world=`);
    expect(again.done.find(d => d.run === done.run)).toMatchObject({ skipped: true, sent: 0 });
    expect(mails(await state('evd-1'), mailId)).toBe(1);

    // Bảng đã chốt: route xem lượt cũ thấy closed, gửi điểm muộn không đổi.
    const v = await get<EventBoardResponse>(`/route/events/board/tb_done?run=${done.run}`, { 'X-Player': 'evd-2' });
    expect(v).toMatchObject({ closed: true, count: 3, me: { rank: 2, score: 200 } });
    expect((await server.fetch('/route/events/board/tb_done')).status).toBe(404);
  });
});

describe('Boss Sự Kiện', () => {
  it('máu chung cộng dồn, pct, fighters, kẹp hpMax; prepare đánh và nhận mốc có ext; route boss', async () => {
    const { boss } = runs;
    const now = Date.now();
    const s = await state('eb-a');
    const fight: Command = { kind: 'event_boss_fight', event: 'tboss' };

    const ext0 = await post<Partial<ServerExt> | null>('/hook/prepare', { playerId: 'eb-a', now, cmd: fight, state: s });
    expect(ext0?.eventBoss).toEqual({ tboss: { run: boss.run, pct: 0 } });

    const hit = (playerId: string, damage: number, world = '') =>
      post('/hook/publish', { playerId, now, cmd: fight, before: s, after: s, world, result: { reward: [], cost: [], meta: { event: 'tboss', run: boss.run, damage, pct: 5 } } });
    await hit('eb-a', 300);
    let st = await get<EventBossState>('/route/events/boss/tboss', { 'X-Player': 'eb-a' });
    expect(st).toEqual({ event: 'tboss', run: boss.run, hpMax: 1000, hpLost: 300, pct: 30, fighters: 1, cleared: false, shared: 'damage' });

    await hit('eb-b', 249);
    await hit('eb-a', 0);
    st = await get<EventBossState>('/route/events/boss/tboss');
    expect(st).toMatchObject({ hpLost: 549, pct: 54, fighters: 2 });

    // Cụm khác máu riêng.
    await hit('eb-c', 100, 's1');
    expect(await get<EventBossState>('/route/events/boss/tboss', { 'X-World': 's1' })).toMatchObject({ hpLost: 100, pct: 10, fighters: 1 });

    // Nhận mốc: ext theo lượt của tiến độ trong state.
    const withBoss: PlayerState = {
      ...s, events: { ...s.events, tboss: { run: boss.run, points: 5, claimed: [], login: 0, loginDay: '', bought: {}, boss: { day: '', fights: 1, best: 30, claimed: [] } } }
    };
    const claim: Command = { kind: 'event_boss_claim', event: 'tboss', index: 0 };
    const ext1 = await post<Partial<ServerExt> | null>('/hook/prepare', { playerId: 'eb-a', now, cmd: claim, state: withBoss });
    expect(ext1?.eventBoss).toEqual({ tboss: { run: boss.run, pct: 54 } });
    // Chưa đánh lượt nào (không có tiến độ boss): không có ext, core từ chối.
    expect(await post('/hook/prepare', { playerId: 'eb-z', now, cmd: claim, state: s })).toBeNull();

    // Vượt máu: kẹp hpMax, pct 100.
    await hit('eb-b', 10_000);
    expect(await get<EventBossState>('/route/events/boss/tboss')).toMatchObject({ hpLost: 1000, pct: 100, fighters: 2, cleared: true });

    expect((await server.fetch('/route/events/boss/tb_live')).status).toBe(404);
  });
});

// Máu chung theo điểm (boss.shared 'points', Gỡ Quảng Cáo).
describe('Boss Sự Kiện máu chung theo điểm', () => {
  it('trừ theo phần điểm tăng của từng người, gửi lại cùng điểm không cộng đôi, bù đủ khi lần trước lỡ', async () => {
    const { pts } = runs;
    const now = Date.now();
    await score('bp-a', 'tpts', pts.run, 0, 10, now);
    let st = await get<EventBossState>('/route/events/boss/tpts');
    expect(st).toEqual({ event: 'tpts', run: pts.run, hpMax: 100, hpLost: 10, pct: 10, fighters: 1, cleared: false, shared: 'points' });

    // Lệnh chạy lại hay hook gọi hai lần với cùng điểm (before cũ, after cùng số): không cộng thêm.
    await score('bp-a', 'tpts', pts.run, 0, 10, now + 1);
    await score('bp-a', 'tpts', pts.run, 9, 10, now + 2);
    expect(await get<EventBossState>('/route/events/boss/tpts')).toMatchObject({ hpLost: 10, fighters: 1 });

    // Điểm không tăng (before bằng after) thì hook không gửi.
    await score('bp-b', 'tpts', pts.run, 7, 7, now);
    expect(await get<EventBossState>('/route/events/boss/tpts')).toMatchObject({ hpLost: 10, fighters: 1 });

    // Lần ghi 10 tới 15 bị lỡ (hook lỗi): lần sau gửi 18 thì cộng đủ 8.
    await score('bp-a', 'tpts', pts.run, 15, 18, now + 3);
    expect(await get<EventBossState>('/route/events/boss/tpts')).toMatchObject({ hpLost: 18, pct: 18, fighters: 1 });

    // Người thứ hai, cụm khác riêng.
    await score('bp-b', 'tpts', pts.run, 0, 30, now + 4);
    await score('bp-c', 'tpts', pts.run, 0, 5, now, 's2');
    expect(await get<EventBossState>('/route/events/boss/tpts')).toMatchObject({ hpLost: 48, pct: 48, fighters: 2, cleared: false });
    expect(await get<EventBossState>('/route/events/boss/tpts', { 'X-World': 's2' })).toMatchObject({ hpLost: 5, fighters: 1 });

    // Lượt đánh biển của sự kiện theo điểm không cộng damage (điểm của lượt đã nằm trong points).
    const s = await state('bp-a');
    const fight: Command = { kind: 'event_boss_fight', event: 'tpts' };
    await post('/hook/publish', {
      playerId: 'bp-a', now, cmd: fight, before: s, after: s, result: { reward: [], cost: [], meta: { event: 'tpts', run: pts.run, damage: 99_999, pct: 40 } }
    });
    expect(await get<EventBossState>('/route/events/boss/tpts')).toMatchObject({ hpLost: 48 });

    // Nhận mốc: lượt của tiến độ có điểm, không cần đã đánh biển; chưa có điểm thì không có ext.
    const claim: Command = { kind: 'event_boss_claim', event: 'tpts', index: 0 };
    const ext = await post<Partial<ServerExt> | null>('/hook/prepare', { playerId: 'bp-a', now, cmd: claim, state: withPoints(s, 'tpts', pts.run, 18) });
    expect(ext?.eventBoss).toEqual({ tpts: { run: pts.run, pct: 48 } });
    expect(await post('/hook/prepare', { playerId: 'bp-z', now, cmd: claim, state: withPoints(s, 'tpts', pts.run, 0) })).toBeNull();

    // Gỡ đủ: kẹp hpMax, cleared cho stunt tắt giao diện sớm.
    await score('bp-b', 'tpts', pts.run, 30, 500, now + 5);
    expect(await get<EventBossState>('/route/events/boss/tpts')).toMatchObject({ hpLost: 100, pct: 100, fighters: 2, cleared: true });
  });

  it('claimRunOf theo điểm: lượt của tiến độ có điểm', () => {
    const s = {
      events: { e: { run: 'e@2027-01-18', points: 4, claimed: [], login: 0, loginDay: '', bought: {} } }
    } as unknown as PlayerState;
    expect(claimRunOf(s, 'e', 0)).toBeNull();
    expect(claimRunOf(s, 'e', 0, true)).toBe('e@2027-01-18');
    const zero = { events: { e: { ...s.events['e']!, points: 0 } } } as unknown as PlayerState;
    expect(claimRunOf(zero, 'e', 0, true)).toBeNull();
  });
});
