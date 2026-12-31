// Boss thế giới: DO WorldBoss chạy trong workerd thật qua createTestHarness (như player-actor.test.ts).
// Mỗi ca dùng một ngày giả riêng để instance `wb:<ngày>` sạch; ngày trước của nó chưa mở nên máu là startHp.
// Kiểm: hit trừ máu không âm, ngã một lần, thư ngã boss gửi một lần cho mọi người đã đánh (cả người nộp sau lúc ngã), máu ngày
// sau theo ngày trước, chốt ngày gửi thưởng hạng và khóa hit, hook prepare, publish, route GET /v1/worldboss.
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestHarness } from 'wrangler';
import type { TestHarness } from 'wrangler';
import { bossOfDay, onlineWorldBoss, worldBossMaxHp, worldBossRankReward } from '@nxt/data';
import type { Command, PlayerState, ServerExt, StateResponse, WorldBossResponse } from '@nxt/core';
import { dayKey, defaultContent } from '@nxt/core';
import type { WorldBossHit, WorldBossSettle } from '../src/objects/WorldBoss';
import { dayEndsAt, prevDay } from '../src/objects/worldboss-ops';

const W = onlineWorldBoss;
let server: TestHarness;

beforeAll(async () => {
  server = createTestHarness({
    root: dirname(dirname(fileURLToPath(import.meta.url))),
    workers: [{
      config: {
        name: 'nxt-worldboss-test',
        main: './test/worldboss-worker.ts',
        compatibility_date: '2026-10-01',
        compatibility_flags: ['nodejs_compat'],
        durable_objects: {
          bindings: [
            { name: 'PLAYER', class_name: 'PlayerActor' },
            { name: 'WORLD_BOSS', class_name: 'WorldBoss' },
            { name: 'BOARD', class_name: 'SeasonLeaderboard' }
          ]
        },
        migrations: [{ tag: 'v1', new_sqlite_classes: ['PlayerActor', 'WorldBoss', 'SeasonLeaderboard'] }]
      }
    }]
  });
  await server.listen();
}, 60_000);

afterAll(async () => { await server?.close(); });

const json = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await server.fetch(path, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  expect(res.status).toBe(200);
  return (await res.json()) as T;
};

const status = (day: string, player = '') => json<WorldBossResponse>(`/wb/status?day=${day}&player=${player}`);
const hit = (day: string, playerId: string, damage: number, at = Date.now(), ref = 0) =>
  json<WorldBossHit>(`/wb/hit?day=${day}`, { playerId, name: `Tên ${playerId}`, damage, at, extra: { ref, power: 1000 } });
const state = async (name: string) => (await json<StateResponse>(`/state?name=${name}`)).state;

/** Số thư mailId (system_mail) trong hộp của người chơi. */
const mails = (s: PlayerState, mailId: string) => s.mail.delivered.filter(x => x === `srv:${mailId}`).length;

/** Chờ tới khi đủ điều kiện (alarm gửi thư chạy bất đồng bộ trong workerd). */
async function until(check: () => Promise<boolean>, ms = 15_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('quá giờ chờ');
}

describe('WorldBoss (Durable Object)', () => {
  it('hit trừ máu, không âm, ngã đúng một lần; status có top và hạng của tôi', async () => {
    const day = '2031-03-03';
    const s0 = await status(day);
    expect(s0).toMatchObject({ boss: bossOfDay(day), day, maxHp: W.startHp, hp: W.startHp, killed: false, top: [], me: null });
    expect(s0.endsAt).toBe(dayEndsAt(day));

    const a = await hit(day, 'k-a', 1_000_000, 1000);
    expect(a).toMatchObject({ hp: W.startHp - 1_000_000, killed: false, justKilled: false, damage: 1_000_000 });
    await hit(day, 'k-b', 2_000_000, 2000);
    const a2 = await hit(day, 'k-a', 500_000, 3000);
    expect(a2.damage).toBe(1_500_000);

    const big = await hit(day, 'k-c', W.startHp * 5, 4000);
    expect(big).toMatchObject({ hp: 0, killed: true, justKilled: true, damage: W.startHp * 5 });
    const after = await hit(day, 'k-b', 10, 5000);
    expect(after).toMatchObject({ hp: 0, killed: true, justKilled: false, damage: 2_000_010 });

    const s = await status(day, 'k-a');
    expect(s).toMatchObject({ hp: 0, killed: true, killedAt: 4000 });
    expect(s.top.map(e => [e.rank, e.playerId, e.score])).toEqual([[1, 'k-c', W.startHp * 5], [2, 'k-b', 2_000_010], [3, 'k-a', 1_500_000]]);
    expect(s.me).toMatchObject({ rank: 3, playerId: 'k-a', name: 'Tên k-a', score: 1_500_000, power: 1000, at: 3000 });
    expect((await status(day, 'ai-do')).me).toBeNull();
  });

  it('sát thương sai (âm, lẻ) bị từ chối, máu không đổi', async () => {
    const day = '2031-03-10';
    for (const bad of [-5, 1.5]) {
      const res = await server.fetch(`/wb/hit?day=${day}`, { method: 'POST', body: JSON.stringify({ playerId: 'x', name: 'x', damage: bad, at: 1 }) });
      expect(res.status).toBe(400);
    }
    expect((await status(day)).hp).toBe(W.startHp);
  });

  it('ngã thì gửi thư ngã boss một lần cho mọi người đã đánh, cả người nộp sau lúc ngã', async () => {
    const day = '2031-03-17';
    const ids = ['m-1', 'm-2', 'm-3'];
    await hit(day, ids[0]!, 10);
    await hit(day, ids[1]!, W.startHp);
    await hit(day, ids[2]!, 77);
    const mailId = `wb:${day}`;
    await until(async () => (await Promise.all(ids.map(state))).every(s => mails(s, mailId) === 1));
    // Đánh thêm sau khi ngã (alarm chạy lại) không gửi thêm thư.
    await hit(day, ids[0]!, 5);
    await new Promise(r => setTimeout(r, 1500));
    for (const id of ids) {
      const s = await state(id);
      expect(mails(s, mailId)).toBe(1);
      const m = s.mail.inbox.filter(x => x.source === W.killMail.source);
      expect(m).toHaveLength(1);
      expect(m[0]!.reward).toEqual(W.killReward);
    }
    // Người chưa đánh không có thư.
    expect(mails(await state('m-ngoai'), mailId)).toBe(0);
  });

  it('máu ngày sau theo tổng máu riêng của người đã đánh hôm qua, có kẹp', async () => {
    const d1 = '2031-04-01';
    const d2 = '2031-04-02';
    expect(prevDay(d2)).toBe(d1);
    await hit(d1, 'r-1', 100, 1, 40_000_000);
    await hit(d1, 'r-2', 100, 2, 60_000_000);
    await hit(d1, 'r-2', 100, 3, 50_000_000);
    expect(await json(`/wb/summary?day=${d1}`)).toEqual({ maxHp: W.startHp, hitters: 2, refSum: 100_000_000 });
    const want = worldBossMaxHp({ maxHp: W.startHp, hitters: 2, refSum: 100_000_000 });
    expect(want).toBe(Math.round(Math.min(W.startHp * W.maxGrow, Math.max(W.startHp * W.maxShrink, W.minHp, W.refShare * 100_000_000))));
    expect((await status(d2)).maxHp).toBe(want);
    // Ngày chưa mở thì summary null, chốt trả ok rỗng, cả hai không tự khởi tạo.
    expect(await json(`/wb/summary?day=2031-04-20`)).toBeNull();
    expect(await json(`/wb/settle?day=2031-04-20&at=${dayEndsAt('2031-04-20')}`)).toEqual({ ok: true, hitters: 0, killed: false, ranked: 0 });
    expect(await json(`/wb/summary?day=2031-04-20`)).toBeNull();
  });

  it('chốt ngày: chưa hết ngày thì từ chối, hết thì gửi thưởng hạng một lần, sau chốt hit bị bỏ qua', async () => {
    const day = '2031-05-05';
    await hit(day, 's-1', 300, 10);
    await hit(day, 's-2', 500, 20);
    await hit(day, 's-3', 300, 5);
    const early = await json<WorldBossSettle>(`/wb/settle?day=${day}&at=${dayEndsAt(day) - 1}`);
    expect(early.ok).toBe(false);
    const done = await json<WorldBossSettle>(`/wb/settle?day=${day}&at=${dayEndsAt(day)}`);
    expect(done).toMatchObject({ ok: true, hitters: 3, killed: false, ranked: 3 });
    expect(await json<WorldBossSettle>(`/wb/settle?day=${day}&at=${dayEndsAt(day)}`)).toMatchObject({ ok: true, already: true, ranked: 3 });
    const closed = await hit(day, 's-1', 1000, 30);
    expect(closed).toMatchObject({ closed: true, damage: 300 });
    const mailId = `wbr:${day}`;
    const order = ['s-2', 's-3', 's-1'];
    await until(async () => (await Promise.all(order.map(state))).every(s => mails(s, mailId) === 1));
    for (const [i, id] of order.entries()) {
      const s = await state(id);
      const m = s.mail.inbox.find(x => x.title.includes(`Hạng ${i + 1} `));
      expect(m?.reward).toEqual(worldBossRankReward(i + 1));
    }
    expect((await status(day, 's-1')).me?.rank).toBe(3);
  });
});

describe('hook worldboss và route', () => {
  const content = defaultContent();
  const today = () => dayKey(Date.now(), content.economy.daily);

  /** State có phiên trận boss đang mở (như sau start_battle), lấy từ PlayerActor thật rồi sửa nhánh boss, battle. */
  async function opened(name: string): Promise<PlayerState> {
    const s = await state(name);
    const day = today();
    const boss = bossOfDay(day);
    return {
      ...s,
      boss: { ...s.boss, day, boss, maxHp: 2_000_000, damage: 0, fights: 0, claimed: [], run: { boss, day, stage: 120, maxHp: 1, hp: 1, seed: 1, at: Date.now() } },
      battle: { ...s.battle, session: { id: 'b1', spec: { mode: 'boss', boss }, seed: 1, at: Date.now(), expiresAt: Date.now() + 600_000 } }
    };
  }

  it('prepare: start_battle boss và submit_battle phiên boss lấy máu chung; lệnh khác không gọi DO', async () => {
    const s = await opened('h-prep');
    const ask = (cmd: Command) => json<Partial<ServerExt> | null>('/hook/prepare', { playerId: 'h-prep', now: Date.now(), cmd, state: s });
    const live = await status(today());
    const open = await ask({ kind: 'start_battle', spec: { mode: 'boss', boss: bossOfDay(today()) } });
    expect(open?.worldBoss).toEqual({ boss: live.boss, day: live.day, maxHp: live.maxHp, hp: live.hp, killed: live.killed });
    const sub = await ask({ kind: 'submit_battle', battleId: 'b1', inputs: [], summary: { winner: 1, duration: 60 } });
    expect(sub?.worldBoss?.day).toBe(today());
    expect(await ask({ kind: 'submit_battle', battleId: 'b9', inputs: [], summary: { winner: 1, duration: 60 } })).toBeNull();
    expect(await ask({ kind: 'start_battle', spec: { mode: 'campaign', stage: 3 } })).toBeNull();
    expect(await ask({ kind: 'boss_start' })).toBeNull();
  });

  it('publish: submit_battle boss trừ máu chung bằng phần total tăng; lệnh khác, lượt ngày cũ không trừ; route trả hạng của tôi', async () => {
    const day = today();
    const before = await opened('h-pub');
    const after: PlayerState = { ...before, boss: { ...before.boss, damage: 12_345, total: before.boss.total + 12_345, run: null } };
    const cmd: Command = { kind: 'submit_battle', battleId: 'b1', inputs: [], summary: { winner: 1, duration: 60 } };
    const hp0 = (await status(day)).hp;
    await json('/hook/publish', { playerId: 'h-pub', now: Date.now(), cmd, before, after });
    const s1 = await status(day, 'h-pub');
    expect(s1.hp).toBe(Math.max(0, hp0 - 12_345));
    expect(s1.me).toMatchObject({ playerId: 'h-pub', score: 12_345 });
    expect(await json(`/wb/summary?day=${day}`)).toMatchObject({ refSum: expect.any(Number) });

    // Lệnh trực tiếp boss_submit (chưa chạy lại sim) không trừ máu.
    await json('/hook/publish', { playerId: 'h-pub', now: Date.now(), cmd: { kind: 'boss_submit', boss: before.boss.boss, damage: 1, time: 60, killed: false }, before, after });
    // Lượt của ngày cũ không trừ máu hôm nay.
    const oldRun = { ...before, boss: { ...before.boss, run: { ...before.boss.run!, day: prevDay(day) } } };
    await json('/hook/publish', { playerId: 'h-pub', now: Date.now(), cmd, before: oldRun, after });
    expect((await status(day, 'h-pub')).me?.score).toBe(12_345);

    const res = await server.fetch('/route/worldboss', { headers: { 'X-Player': 'h-pub' } });
    const body = (await res.json()) as WorldBossResponse;
    expect(body).toMatchObject({ day, boss: bossOfDay(day), me: { playerId: 'h-pub', score: 12_345 } });
  });
});

// Hai cụm

describe('hai cụm không lẫn Boss thế giới', () => {
  it('cùng ngày ở Alpha và s1 là hai boss; hook và route theo cụm; công thức máu đọc ngày trước của cùng cụm', async () => {
    const day = '2031-06-10';
    const statusW = (w: string, player = '') => json<WorldBossResponse>(`/wb/status?day=${day}&player=${player}&world=${w}`);
    const hitW = (w: string, playerId: string, damage: number) =>
      json<WorldBossHit>(`/wb/hit?day=${day}&world=${w}`, { playerId, name: `Tên ${playerId}`, damage, at: Date.now(), extra: { ref: 0, power: 1000 } });
    const a0 = await statusW('');
    const s0 = await statusW('s1');
    expect(s0.maxHp).toBe(a0.maxHp);
    await hitW('', 'wb_alpha', 1000);
    await hitW('s1', 'wb_s1', 300);
    const a1 = await statusW('', 'wb_s1');
    const s1 = await statusW('s1', 'wb_s1');
    expect(a1.hp).toBe(a0.hp - 1000);
    expect(s1.hp).toBe(s0.hp - 300);
    expect(a1.me).toBeNull();
    expect(s1.me).toMatchObject({ playerId: 'wb_s1', score: 300 });
    expect(s1.top.map(x => x.playerId)).toEqual(['wb_s1']);
    // Ngày sau ở s1 tính máu theo ngày trước của s1 (một người đánh), không theo Alpha.
    const next = '2031-06-11';
    const sNext = await json<WorldBossResponse>(`/wb/status?day=${next}&world=s1`);
    const aNext = await json<WorldBossResponse>(`/wb/status?day=${next}`);
    expect(sNext.maxHp).toBe(worldBossMaxHp(await json(`/wb/summary?day=${day}&world=s1`)));
    expect(aNext.maxHp).toBe(worldBossMaxHp(await json(`/wb/summary?day=${day}`)));
  });

  it('hook publish của nhân vật s1 trừ máu boss s1 và gửi bảng s1/boss:<ngày>; route theo X-World', async () => {
    const content = defaultContent();
    const day = dayKey(Date.now(), content.economy.daily);
    const boss = bossOfDay(day);
    const base = await state('h-s1');
    const before: PlayerState = {
      ...base,
      boss: { ...base.boss, day, boss, maxHp: 2_000_000, damage: 0, fights: 0, claimed: [], run: { boss, day, stage: 120, maxHp: 1, hp: 1, seed: 1, at: Date.now() } },
      battle: { ...base.battle, session: { id: 'b1', spec: { mode: 'boss', boss }, seed: 1, at: Date.now(), expiresAt: Date.now() + 600_000 } }
    };
    const after: PlayerState = { ...before, boss: { ...before.boss, damage: 4321, total: before.boss.total + 4321, run: null } };
    const cmd: Command = { kind: 'submit_battle', battleId: 'b1', inputs: [], summary: { winner: 1, duration: 60 } };
    const hpA = (await json<WorldBossResponse>(`/wb/status?day=${day}`)).hp;
    await json('/hook/publish', { playerId: 'h-s1', now: Date.now(), cmd, before, after, world: 's1' });
    const s = await json<WorldBossResponse>(`/wb/status?day=${day}&world=s1&player=h-s1`);
    expect(s.me).toMatchObject({ playerId: 'h-s1', score: 4321 });
    expect((await json<WorldBossResponse>(`/wb/status?day=${day}`)).hp).toBe(hpA);
    const boardS1 = await json<{ playerId: string }[]>(`/board/top?name=${encodeURIComponent(`s1/boss:${day}`)}`);
    expect(boardS1.map(x => x.playerId)).toContain('h-s1');
    const boardA = await json<{ playerId: string }[]>(`/board/top?name=${encodeURIComponent(`boss:${day}`)}`);
    expect(boardA.map(x => x.playerId)).not.toContain('h-s1');
    const res = await server.fetch('/route/worldboss', { headers: { 'X-Player': 'h-s1', 'X-World': 's1' } });
    expect(((await res.json()) as WorldBossResponse).me).toMatchObject({ playerId: 'h-s1', score: 4321 });
    const resA = await server.fetch('/route/worldboss', { headers: { 'X-Player': 'h-s1' } });
    expect(((await resA.json()) as WorldBossResponse).me).toBeNull();
  });
});
