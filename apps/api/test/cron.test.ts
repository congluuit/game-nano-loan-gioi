// runCron với giờ giả, KV giả (Map) và hàm chốt giả: việc theo ngày, thứ Hai chốt tuần gate, sang mùa chốt arena, chạy lại
// không làm hai lần, thiếu hàm của task khác thì bỏ qua có log rồi làm bù, lỗi một việc không chặn việc khác, live:events.
import { describe, expect, it } from 'vitest';
import { dayKey, defaultContent, weekKey } from '@nxt/core';
import { arenaSeason } from '@nxt/data';
import type { BoardId } from '@nxt/data';
import { CRON_MARK_PREFIX, DAY_MS, LIVE_EVENTS_KEY, runCron, settleJobs } from '../src/cron/run';
import type { CronDeps, CronKv, LiveEvents } from '../src/cron/run';

const content = defaultContent();
const daily = content.economy.daily;

class MemoryKv implements CronKv {
  map = new Map<string, string>();
  async get(key: string) { return this.map.get(key) ?? null; }
  async put(key: string, value: string) { this.map.set(key, value); }
}

/** Khóa kỳ giống ý api-leaderboard: ngày game, thứ Hai của tuần, số mùa đấu trường. */
function period(board: BoardId, t: number): string {
  const day = dayKey(t, daily);
  if (board === 'boss') return day;
  if (board === 'gate') return weekKey(t, daily);
  if (board === 'arena') return String(arenaSeason(day));
  return 'forever';
}

function harness(over: Partial<CronDeps> = {}) {
  const kv = new MemoryKv();
  const boards: string[] = [];
  const bosses: string[] = [];
  const logs: string[] = [];
  const deps: CronDeps = {
    content, kv, period,
    settleBoard: async (b, p) => { boards.push(`${b}:${p}`); },
    settleWorldBoss: async day => { bosses.push(day); },
    purgeAuth: async () => 2,
    lookbackDays: 1,
    log: m => logs.push(m),
    ...over
  };
  return { kv, boards, bosses, logs, deps };
}

/** 05:00 giờ Việt Nam của ngày game day (22:00 UTC hôm trước). */
const at5 = (day: string) => Date.parse(`${day}T05:00:00+07:00`);

describe('cron', () => {
  it('ngày thường: chốt bảng boss và Boss thế giới hôm qua, dọn phiên', async () => {
    const h = harness();
    const rep = await runCron(at5('2026-11-05'), h.deps); // thứ Năm
    expect(rep.day).toBe('2026-11-05');
    expect(h.bosses).toEqual(['2026-11-04']);
    expect(h.boards).toEqual(['boss:2026-11-04']);
    expect(rep.purged).toBe(2);
    expect(h.kv.map.has(`${CRON_MARK_PREFIX}wb:2026-11-04`)).toBe(true);
    expect(h.kv.map.has(`${CRON_MARK_PREFIX}board:boss:2026-11-04`)).toBe(true);
  });

  it('thứ Hai: chốt thêm bảng gate tuần trước', async () => {
    const h = harness();
    await runCron(at5('2026-11-09'), h.deps);
    expect(h.boards).toEqual(['gate:2026-11-02', 'boss:2026-11-08']);
  });

  it('sang mùa đấu trường: không chốt bảng arena điểm cũ (bậc thang trả thưởng mùa riêng), bảng khác chốt như thường', async () => {
    // arena.epoch 2026-01-26, mùa 7 mở cùng ngày hết mùa Pass 1.
    const start7 = '2026-12-28';
    expect(arenaSeason(start7)).toBe(7);
    const h = harness();
    await runCron(at5(start7), h.deps);
    expect(h.boards).toEqual(['gate:2026-12-21', 'boss:2026-12-27']);
  });

  it('chạy trễ trong ngày vẫn ra cùng việc, chạy lại không làm hai lần', async () => {
    const h = harness();
    await runCron(at5('2026-11-09') + 9 * 3_600_000, h.deps);
    const rep = await runCron(at5('2026-11-09') + 10 * 3_600_000, h.deps);
    expect(h.boards).toEqual(['gate:2026-11-02', 'boss:2026-11-08']);
    expect(h.bosses).toEqual(['2026-11-08']);
    expect(rep.done).toEqual([]);
    expect(rep.skipped).toEqual(['wb:2026-11-08', 'board:gate:2026-11-02', 'board:boss:2026-11-08']);
  });

  it('lỡ hai ngày thì lần sau làm bù trong lookback, không trùng việc', async () => {
    const h = harness({ lookbackDays: 3 });
    await runCron(at5('2026-11-08'), h.deps);
    h.boards.length = 0; h.bosses.length = 0;
    await runCron(at5('2026-11-11'), h.deps); // lỡ 09 và 10
    expect(h.bosses).toEqual(['2026-11-08', '2026-11-09', '2026-11-10']);
    expect(h.boards).toEqual(['gate:2026-11-02', 'boss:2026-11-08', 'boss:2026-11-09', 'boss:2026-11-10']);
  });

  it('thiếu hàm của task khác: bỏ qua có log, không ghi mốc, có hàm thì làm bù', async () => {
    const h = harness({ settleBoard: undefined, settleWorldBoss: undefined });
    const rep = await runCron(at5('2026-11-05'), h.deps);
    expect(rep.missing).toEqual(['wb:2026-11-04', 'board:boss:2026-11-04']);
    expect(h.logs.some(l => l.includes('chưa có settleBoard'))).toBe(true);
    expect(h.logs.some(l => l.includes('chưa có settleWorldBoss'))).toBe(true);
    expect([...h.kv.map.keys()].some(k => k.startsWith(CRON_MARK_PREFIX))).toBe(false);

    const later = harness({ lookbackDays: 2 });
    later.kv.map = h.kv.map;
    await runCron(at5('2026-11-06'), later.deps);
    expect(later.bosses).toEqual(['2026-11-04', '2026-11-05']);
  });

  it('một việc lỗi không chặn việc khác, không ghi mốc việc lỗi', async () => {
    const h = harness({ settleWorldBoss: async () => { throw new Error('DO bận'); }, purgeAuth: async () => { throw new Error('D1 bận'); } });
    const rep = await runCron(at5('2026-11-05'), h.deps);
    expect(rep.failed).toEqual(['wb:2026-11-04', 'auth']);
    expect(h.boards).toEqual(['boss:2026-11-04']);
    expect(h.kv.map.has(`${CRON_MARK_PREFIX}wb:2026-11-04`)).toBe(false);
    expect(rep.events).toBe('written');
  });

  it('settleJobs không có bảng trọn đời, không chốt bảng arena điểm cũ (bậc thang trả thưởng mùa riêng)', () => {
    const jobs = settleJobs(at5('2026-12-28'), { content, period, lookbackDays: 3 });
    expect(jobs.some(j => j.board === 'tower')).toBe(false);
    expect(jobs.some(j => j.board === 'arena')).toBe(false);
    expect(jobs.map(j => j.key)).toContain('board:boss:2026-12-27');
  });

  it('live:events: ghi theo lịch, giữ bản admin đặt tay trong tuần, sang tuần thì ghi lại', async () => {
    const h = harness();
    const mon = at5('2026-11-09');
    await runCron(mon, h.deps);
    const v = JSON.parse(h.kv.map.get(LIVE_EVENTS_KEY)!) as LiveEvents;
    expect(v.week).toBe('2026-11-09');
    expect(v.events.length).toBeGreaterThan(0);
    expect(v.events[0]!.startAt).toBeLessThanOrEqual(mon);

    const manual: LiveEvents = { ...v, events: [], manual: true };
    h.kv.map.set(LIVE_EVENTS_KEY, JSON.stringify(manual));
    expect((await runCron(mon + DAY_MS, h.deps)).events).toBe('manual');
    expect(JSON.parse(h.kv.map.get(LIVE_EVENTS_KEY)!)).toEqual(manual);

    expect((await runCron(mon + 7 * DAY_MS, h.deps)).events).toBe('written');
    expect((JSON.parse(h.kv.map.get(LIVE_EVENTS_KEY)!) as LiveEvents).week).toBe('2026-11-16');
  });
});
