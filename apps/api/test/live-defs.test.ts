// Sự kiện admin tạo (PUT /v1/admin/live/defs qua putLiveDefs), bản đặt tay có until giữ qua tuần, cron và các
// đường ghi live:events khác giữ nguyên defs, GET /v1/live (readLiveConfig) trả defs, until. Chạy Node với KV giả (Map), giờ giả.
import { describe, expect, it } from 'vitest';
import { defaultContent, validateLiveDefs } from '@nxt/core';
import type { LiveEvents } from '@nxt/core';
import type { EventDef } from '@nxt/data';
import type { Env } from '../src/env';
import { putLiveDefs, putLiveEvents, putLiveSeasons, putLiveWeekly, readLiveConfig, resetLiveEvents } from '../src/admin/live-kv';
import { ApiError } from '../src/routes/errors';
import { LIVE_EVENTS_KEY, runCron, writeLiveEvents } from '../src/cron/run';
import type { CronDeps } from '../src/cron/run';

const content = defaultContent();

class MemoryKv {
  map = new Map<string, string>();
  async get(key: string) { return this.map.get(key) ?? null; }
  async put(key: string, value: string) { this.map.set(key, value); }
}

function fakeEnv() {
  const kv = new MemoryKv();
  return { kv, env: { CONTENT: kv } as unknown as Env };
}

const stored = (kv: MemoryKv) => JSON.parse(kv.map.get(LIVE_EVENTS_KEY) ?? 'null') as LiveEvents | null;
/** 05:00 giờ Việt Nam của ngày game day. */
const at5 = (day: string) => Date.parse(`${day}T05:00:00+07:00`);
const H = 3_600_000;

/** Sự kiện admin tạo: chép Ra Mắt Na Tra, id mới, chạy 20/11 tới. */
function sampleDef(id = 'admin_thu_nghiem'): EventDef {
  const base = content.events.events.find(e => e.id === 'ra_mat_na_tra')!;
  return { ...structuredClone(base), id, start: '2026-11-20T05:00:00+07:00', end: '2026-11-27T05:00:00+07:00' };
}

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof ApiError) return e.status;
    throw e;
  }
}

describe('PUT /v1/admin/live/defs (putLiveDefs)', () => {
  it('hợp lệ: ghi defs vào live:events, lịch thấy sự kiện khi tới ngày, GET /v1/live trả defs', async () => {
    const { kv, env } = fakeEnv();
    const now = at5('2026-11-21') + 2 * H;
    const r = await putLiveDefs(env, { defs: [sampleDef()] }, now);
    expect(r.ok).toBe(true);
    const v = stored(kv)!;
    expect(v.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
    expect(v.manual).toBeUndefined();
    expect(v.events.map(e => e.id)).toContain('admin_thu_nghiem');
    const live = await readLiveConfig(env, true, now);
    expect(live.events?.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
    // Mảng rỗng là xóa hết.
    expect((await putLiveDefs(env, { defs: [] }, now)).ok).toBe(true);
    expect(stored(kv)!.defs).toBeUndefined();
    expect(stored(kv)!.events.map(e => e.id)).not.toContain('admin_thu_nghiem');
  });

  it('thân sai cấu trúc thì 400, không ghi', async () => {
    const { kv, env } = fakeEnv();
    const now = at5('2026-11-21');
    const { start: _s, ...noStart } = sampleDef();
    for (const body of [
      null, [], { defs: 'x' }, { defs: [1] }, { defs: [{ ...sampleDef(), id: 'Có Dấu' }] }, { defs: [noStart] },
      { defs: [{ ...sampleDef(), kind: 3 }] }, { defs: Array.from({ length: 51 }, (_, i) => sampleDef(`ad_${i}`)) }
    ]) {
      expect(await status(putLiveDefs(env, body, now))).toBe(400);
    }
    expect(kv.map.has(LIVE_EVENTS_KEY)).toBe(false);
  });

  // validateLiveDefs: khi trả rỗng thì bỏ qua ca này.
  const dup = { ...sampleDef(), id: 'tuan_ruong' };
  it.skipIf(validateLiveDefs([dup], content).length === 0)('validateLiveDefs báo lỗi (id trùng dữ liệu) thì trả errors, không ghi', async () => {
    const { kv, env } = fakeEnv();
    const r = await putLiveDefs(env, { defs: [dup] }, at5('2026-11-21'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBeGreaterThan(0);
    expect(kv.map.has(LIVE_EVENTS_KEY)).toBe(false);
  });

  it('giữ bản đặt tay và until khi thay defs', async () => {
    const { kv, env } = fakeEnv();
    const now = at5('2026-11-10');
    const start = at5('2026-11-09');
    await putLiveEvents(env, { week: '2026-11-09', until: '2026-11-23', events: [{ id: 'tuan_ruong', startAt: start, endAt: start + 7 * 24 * H }] }, now);
    await putLiveDefs(env, { defs: [sampleDef()] }, now);
    const v = stored(kv)!;
    expect(v).toMatchObject({ manual: true, week: '2026-11-09', until: '2026-11-23' });
    expect(v.events.map(e => e.id)).toEqual(['tuan_ruong']);
    expect(v.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
  });
});

describe('bản đặt tay có until', () => {
  const start = at5('2026-11-09');
  const body = (until?: unknown) => ({ week: '2026-11-09', ...(until === undefined ? {} : { until }), events: [{ id: 'tuan_ruong', startAt: start, endAt: start + 7 * 24 * H }] });

  it('kiểm until: thứ Hai, không trước week, không quá 8 tuần tới', async () => {
    const { env } = fakeEnv();
    const now = at5('2026-11-10');
    expect(await status(putLiveEvents(env, body('2026-11-10'), now))).toBe(400); // thứ Ba
    expect(await status(putLiveEvents(env, body('2026-11-02'), now))).toBe(400); // trước week
    expect(await status(putLiveEvents(env, body('2027-01-11'), now))).toBe(400); // 9 tuần sau tuần 2026-11-09
    expect(await status(putLiveEvents(env, body('23/11/2026'), now))).toBe(400);
    expect(await status(putLiveEvents(env, body('2027-01-04'), now))).toBe(200); // đúng 8 tuần
    expect(await status(putLiveEvents(env, body(null), now))).toBe(200);
  });

  it('cron giữ manual tới hết tuần until rồi trả về lịch data, defs còn nguyên', async () => {
    const { kv, env } = fakeEnv();
    await putLiveDefs(env, { defs: [sampleDef()] }, at5('2026-11-09'));
    await putLiveEvents(env, body('2026-11-16'), at5('2026-11-09') + H);
    const deps = { content, kv };
    expect(await writeLiveEvents(at5('2026-11-12'), deps)).toBe('manual');
    expect(await writeLiveEvents(at5('2026-11-16'), deps)).toBe('manual'); // tuần sau, còn trong until
    expect(await writeLiveEvents(at5('2026-11-22'), deps)).toBe('manual');
    expect(stored(kv)).toMatchObject({ manual: true, until: '2026-11-16' });
    expect(await writeLiveEvents(at5('2026-11-23'), deps)).toBe('written'); // qua tuần until
    const v = stored(kv)!;
    expect(v.manual).toBeUndefined();
    expect(v.until).toBeUndefined();
    expect(v.week).toBe('2026-11-23');
    expect(v.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
    expect(v.events.map(e => e.id)).toContain('admin_thu_nghiem'); // def chạy tới 27/11
  });

  it('không until thì như cũ: sang tuần sau cron ghi lại', async () => {
    const { kv, env } = fakeEnv();
    await putLiveEvents(env, body(), at5('2026-11-09'));
    expect(await writeLiveEvents(at5('2026-11-16'), { content, kv })).toBe('written');
    expect(stored(kv)!.manual).toBeUndefined();
  });

  it('PUT weekly, seasons giữ until và defs của bản đặt tay; reset bỏ manual nhưng giữ defs', async () => {
    const { kv, env } = fakeEnv();
    const now = at5('2026-11-17');
    await putLiveDefs(env, { defs: [sampleDef()] }, now);
    const s = at5('2026-11-16');
    await putLiveEvents(env, { week: '2026-11-16', until: '2026-11-30', events: [{ id: 'tuan_ruong', startAt: s, endAt: s + 7 * 24 * H }] }, now);
    const weeklyIds = content.events.events.filter(e => e.repeat === 'weekly').map(e => e.id);
    await putLiveWeekly(env, { off: { '2026-11-23': [weeklyIds[0]!] } }, now);
    expect(stored(kv)).toMatchObject({ manual: true, until: '2026-11-30', off: { '2026-11-23': [weeklyIds[0]] } });
    expect(stored(kv)!.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
    const theme = content.season.themes[0]!.id;
    const { contentSeasonAt } = await import('@nxt/data');
    const cur = Math.max(1, contentSeasonAt(now, content.season));
    await putLiveSeasons(env, { seasons: { [String(cur + 1)]: theme } }, now);
    expect(stored(kv)).toMatchObject({ manual: true, until: '2026-11-30' });
    expect(stored(kv)!.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
    await resetLiveEvents(env, now);
    const v = stored(kv)!;
    expect(v.manual).toBeUndefined();
    expect(v.until).toBeUndefined();
    expect(v.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
  });

  it('đặt tay được sự kiện admin tạo', async () => {
    const { kv, env } = fakeEnv();
    const now = at5('2026-11-17');
    await putLiveDefs(env, { defs: [sampleDef()] }, now);
    const s = at5('2026-11-20');
    await putLiveEvents(env, { week: '2026-11-16', events: [{ id: 'admin_thu_nghiem', startAt: s, endAt: s + 3 * 24 * H }] }, now);
    expect(stored(kv)!.events).toEqual([{ id: 'admin_thu_nghiem', run: 'admin_thu_nghiem@2026-11-20', startAt: s, endAt: s + 3 * 24 * H }]);
  });
});

describe('cron', () => {
  function deps(kv: MemoryKv, over: Partial<CronDeps> = {}): CronDeps {
    return { content, kv, period: () => 'forever', settleBoard: async () => {}, settleWorldBoss: async () => {}, lookbackDays: 1, log: () => {}, ...over };
  }

  it('runCron gọi settleEvents mỗi lần, lỗi thì ghi failed, không chặn việc khác; giữ defs khi ghi lại live:events', async () => {
    const { kv, env } = fakeEnv();
    await putLiveDefs(env, { defs: [sampleDef()] }, at5('2026-11-12'));
    const calls: number[] = [];
    const now = at5('2026-11-21');
    const rep = await runCron(now, deps(kv, { settleEvents: async t => { calls.push(t); } }));
    expect(calls).toEqual([now]);
    expect(rep.done).toContain('event-boards');
    expect(rep.events).toBe('written');
    expect(stored(kv)!.defs?.map(d => d.id)).toEqual(['admin_thu_nghiem']);
    expect(stored(kv)!.events.map(e => e.id)).toContain('admin_thu_nghiem');

    const bad = await runCron(now, deps(kv, { settleEvents: async () => { throw new Error('hỏng'); } }));
    expect(bad.failed).toContain('event-boards');
    expect(bad.events).toBe('written');
  });

  it('def hỏng trong KV không làm hỏng lịch: events tính như không có def, defs vẫn giữ', async () => {
    const { kv } = fakeEnv();
    const broken = { ...sampleDef('ad_hong'), start: 'không phải ngày' };
    await kv.put(LIVE_EVENTS_KEY, JSON.stringify({ week: '2026-11-16', events: [], at: 0, defs: [broken] }));
    expect(await writeLiveEvents(at5('2026-11-21'), { content, kv })).toBe('written');
    const v = stored(kv)!;
    expect(v.defs?.map(d => d.id)).toEqual(['ad_hong']);
    expect(v.events.map(e => e.id)).not.toContain('ad_hong');
  });
});
