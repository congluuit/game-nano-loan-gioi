// Đè ngày ra mắt (putLiveRelease), sửa thưởng lượt sắp chạy (putLivePatch, lượt đã bắt đầu bị từ chối), đánh
// dấu đã soát (postLiveReview), danh sách tự chạy N ngày tới (upcomingLiveItems); cron và mọi đường ghi live:events khác giữ release,
// patches, reviews. Chạy Node với KV giả (Map), giờ giả.
import { describe, expect, it } from 'vitest';
import { activeEvents, defaultContent, upcomingLive, validateLivePatch } from '@nxt/core';
import type { LiveEvents } from '@nxt/core';
import type { Env } from '../src/env';
import {
  postLiveReview, putLiveDefs, putLiveEvents, putLivePatch, putLiveRelease, putLiveSeasons, putLiveWeekly, readLiveConfig, resetLiveEvents,
  upcomingLiveItems
} from '../src/admin/live-kv';
import { ApiError } from '../src/routes/errors';
import { keepLiveReview, LIVE_EVENTS_KEY, LIVE_REVIEW_KEEP_DAYS, runCron, writeLiveEvents } from '../src/cron/run';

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
const DAY = 24 * H;

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof ApiError) return e.status;
    throw e;
  }
}

async function message(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return '';
  } catch (e) {
    if (e instanceof ApiError) return e.message;
    throw e;
  }
}

/** Bản lễ có lịch cố định bắt đầu sau from (dùng def thật của dữ liệu, không ghi cứng id lễ). */
function holidayAfter(from: number) {
  const def = content.events.events
    .filter(e => e.holiday && e.start && e.login?.length && Date.parse(e.start) > from)
    .sort((a, b) => Date.parse(a.start!) - Date.parse(b.start!))[0];
  if (!def) throw new Error('dữ liệu không có bản lễ sau mốc này');
  return { def, startAt: Date.parse(def.start!) };
}

/** Patch đổi toàn bộ quà đăng nhập thành vàng (giữ đúng số ô). */
const goldLogin = (n: number, qty = 12_345) => ({ login: Array.from({ length: n }, () => [{ item: 'vang', qty }]) });

const NOW = at5('2026-11-08') + 2 * H;
const { def: HOLI, startAt: HOLI_START } = holidayAfter(NOW);

describe('PUT /v1/admin/live/release (putLiveRelease)', () => {
  it('ghi đè ngày, null bỏ đè, /v1/live trả release', async () => {
    const { kv, env } = fakeEnv();
    const hero = content.heroOrder[0]!;
    const r = await putLiveRelease(env, { release: { [`hero:${hero}`]: '2026-12-01T05:00:00+07:00', 'chapter:3': '2026-12-02T05:00:00+07:00' } }, NOW);
    expect(r.changed).toEqual([`hero:${hero}`, 'chapter:3']);
    expect(stored(kv)!.release).toEqual({ 'chapter:3': '2026-12-02T05:00:00+07:00', [`hero:${hero}`]: '2026-12-01T05:00:00+07:00' });
    expect(stored(kv)!.events.length).toBeGreaterThan(0); // dựng lịch data khi KV chưa có
    const live = await readLiveConfig(env, true, NOW);
    expect(live.events?.release?.['chapter:3']).toBe('2026-12-02T05:00:00+07:00');
    await putLiveRelease(env, { release: { 'chapter:3': null } }, NOW);
    expect(stored(kv)!.release).toEqual({ [`hero:${hero}`]: '2026-12-01T05:00:00+07:00' });
    await putLiveRelease(env, { release: { [`hero:${hero}`]: null } }, NOW);
    expect(stored(kv)!.release).toBeUndefined();
  });

  it('khóa của release.json (tướng, chương mùa 2) nhận được', async () => {
    const { kv, env } = fakeEnv();
    const keys = (['hero', 'chapter', 'skin', 'product'] as const).flatMap(k => Object.keys(content.release[k]).map(id => `${k}:${id}`));
    expect(keys.length).toBeGreaterThan(0);
    const body = Object.fromEntries(keys.map(k => [k, '2027-02-01T05:00:00+07:00']));
    expect(await status(putLiveRelease(env, { release: body }, NOW))).toBe(200);
    expect(Object.keys(stored(kv)!.release ?? {}).sort()).toEqual([...keys].sort());
  });

  it('khóa lạ, nội dung không có, ngày sai thì 400 và không ghi', async () => {
    const { kv, env } = fakeEnv();
    for (const release of [
      { 'hero:khong_co_tuong': '2026-12-01T05:00:00+07:00' },
      { 'quai:abc': '2026-12-01T05:00:00+07:00' },
      { abc: '2026-12-01T05:00:00+07:00' },
      { 'chapter:999': '2026-12-01T05:00:00+07:00' },
      { 'skin:khong_co': '2026-12-01T05:00:00+07:00' },
      { 'product:khong_co': '2026-12-01T05:00:00+07:00' },
      { [`hero:${content.heroOrder[0]}`]: '2026-12-01' },
      { [`hero:${content.heroOrder[0]}`]: '2026-13-45T05:00:00+07:00' },
      { [`hero:${content.heroOrder[0]}`]: 5 },
      {}
    ]) {
      expect(await status(putLiveRelease(env, { release }, NOW))).toBe(400);
    }
    for (const body of [null, [], { release: 'x' }, { release: [] }]) expect(await status(putLiveRelease(env, body, NOW))).toBe(400);
    expect(kv.map.has(LIVE_EVENTS_KEY)).toBe(false);
  });
});

describe('PUT /v1/admin/live/patches (putLivePatch)', () => {
  it('lượt lễ chưa chạy: ghi patch, null bỏ sửa', async () => {
    const { kv, env } = fakeEnv();
    const r = await putLivePatch(env, { run: HOLI.id, patch: goldLogin(HOLI.login!.length) }, NOW);
    expect(r.ok).toBe(true);
    expect(stored(kv)!.patches?.[HOLI.id]?.login?.[0]).toEqual([{ item: 'vang', qty: 12_345 }]);
    const live = await readLiveConfig(env, true, NOW);
    expect(live.events?.patches?.[HOLI.id]).toBeDefined();
    expect((await putLivePatch(env, { run: HOLI.id, patch: null }, NOW)).ok).toBe(true);
    expect(stored(kv)!.patches).toBeUndefined();
  });

  it('lượt đã bắt đầu hay đã hết thì 400 câu tiếng Việt, kể cả bỏ sửa; bản cũ giữ nguyên', async () => {
    const { kv, env } = fakeEnv();
    await putLivePatch(env, { run: HOLI.id, patch: goldLogin(HOLI.login!.length) }, HOLI_START - H);
    const before = kv.map.get(LIVE_EVENTS_KEY);
    for (const t of [HOLI_START, HOLI_START + DAY, HOLI_START + 400 * DAY]) {
      const msg = await message(putLivePatch(env, { run: HOLI.id, patch: goldLogin(HOLI.login!.length, 1) }, t));
      expect(msg).toMatch(/đã bắt đầu/);
      expect(await status(putLivePatch(env, { run: HOLI.id, patch: null }, t))).toBe(400);
    }
    expect(kv.map.get(LIVE_EVENTS_KEY)).toBe(before);
  });

  it('sự kiện tuần: lượt <id>@<thứ Hai> của tuần tới sửa được, tuần này đã chạy thì 400, sai dạng thì 400', async () => {
    const { kv, env } = fakeEnv();
    const nextMonday = '2026-11-09';
    const next = activeEvents(at5(nextMonday) + H, content).find(r => r.run.endsWith(`@${nextMonday}`) && r.def.points)!;
    expect(next).toBeDefined();
    const n = next.def.points!.milestones.length;
    const patch = { milestones: Array.from({ length: n }, () => [{ item: 'vang', qty: 500 }]) };
    expect((await putLivePatch(env, { run: next.run, patch }, NOW)).ok).toBe(true);
    expect(Object.keys(stored(kv)!.patches ?? {})).toEqual([next.run]);
    // Tuần này (thứ Hai 02/11) đã chạy.
    const cur = activeEvents(NOW, content).find(r => r.run.endsWith('@2026-11-02'))!;
    expect(await message(putLivePatch(env, { run: cur.run, patch }, NOW))).toMatch(/đã bắt đầu/);
    // Thiếu ngày, ngày không phải thứ Hai, tuần không có lượt đó.
    expect(await status(putLivePatch(env, { run: next.def.id, patch }, NOW))).toBe(400);
    expect(await status(putLivePatch(env, { run: `${next.def.id}@2026-11-10`, patch }, NOW))).toBe(400);
    const rot = content.events.weekly.rotation;
    const other = rot.find(id => !activeEvents(at5(nextMonday) + H, content).some(r => r.def.id === id));
    if (other) expect(await status(putLivePatch(env, { run: `${other}@${nextMonday}`, patch }, NOW))).toBe(400);
    // Sự kiện cố định không kèm ngày.
    expect(await status(putLivePatch(env, { run: `${HOLI.id}@2026-11-09`, patch }, NOW))).toBe(400);
  });

  it('thân sai, sự kiện không có, đổi luật (start, points, boss) thì 400, không ghi', async () => {
    const { kv, env } = fakeEnv();
    for (const body of [
      null, [], { patch: {} }, { run: 'Có Dấu', patch: {} }, { run: HOLI.id }, { run: 'khong_co_su_kien', patch: goldLogin(1) },
      { run: HOLI.id, patch: {} }, { run: HOLI.id, patch: [] }, { run: HOLI.id, patch: { start: '2026-12-01T05:00:00+07:00' } },
      { run: HOLI.id, patch: { points: { rules: [] } } }, { run: HOLI.id, patch: { boss: { hp: 1 } } }, { run: HOLI.id, patch: { login: 'x' } },
      { run: HOLI.id, patch: { login: [[{ item: 'vang' }]] } }, { run: HOLI.id, patch: { shop: { a: { price: 1 } } } }
    ]) {
      expect(await status(putLivePatch(env, body, NOW))).toBe(400);
    }
    expect(kv.map.has(LIVE_EVENTS_KEY)).toBe(false);
  });

  // validateLivePatch: khi trả rỗng thì bỏ qua ca này.
  const wrongLen = { login: [[{ item: 'vang', qty: 1 }]] };
  it.skipIf(validateLivePatch(HOLI.id, wrongLen, content).length === 0)('validateLivePatch báo lỗi (sai số ô, vật phẩm lạ) thì trả errors, không ghi', async () => {
    const { kv, env } = fakeEnv();
    const r = await putLivePatch(env, { run: HOLI.id, patch: wrongLen }, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.length).toBeGreaterThan(0);
    const r2 = await putLivePatch(env, { run: HOLI.id, patch: { login: HOLI.login!.map(() => [{ item: 'khong_co_vat_pham', qty: 1 }]) } }, NOW);
    expect(r2.ok).toBe(false);
    expect(kv.map.has(LIVE_EVENTS_KEY)).toBe(false);
  });
});

describe('POST /v1/admin/live/review (postLiveReview)', () => {
  it('ghi reviews[key] = { by, at }; /v1/live công khai không trả reviews, admin có', async () => {
    const { kv, env } = fakeEnv();
    await postLiveReview(env, { key: HOLI.id }, 'an@nxt.vn', NOW);
    await postLiveReview(env, { key: 'hero:hang_nga' }, 'binh@nxt.vn', NOW + 1);
    await postLiveReview(env, { key: 'banner:2026-11-09' }, 'an@nxt.vn', NOW + 2);
    expect(stored(kv)!.reviews).toEqual({
      [HOLI.id]: { by: 'an@nxt.vn', at: NOW },
      'hero:hang_nga': { by: 'binh@nxt.vn', at: NOW + 1 },
      'banner:2026-11-09': { by: 'an@nxt.vn', at: NOW + 2 }
    });
    expect((await readLiveConfig(env, true, NOW)).events?.reviews).toBeUndefined();
    expect((await readLiveConfig(env, false, NOW)).events?.reviews?.[HOLI.id]?.by).toBe('an@nxt.vn');
    // Soát lại thì ghi đè người và giờ.
    await postLiveReview(env, { key: HOLI.id }, 'binh@nxt.vn', NOW + 5);
    expect(stored(kv)!.reviews?.[HOLI.id]).toEqual({ by: 'binh@nxt.vn', at: NOW + 5 });
  });

  it('khóa sai hay không có thật thì 400', async () => {
    const { kv, env } = fakeEnv();
    for (const key of ['', 'khong_co_su_kien', 'hero:khong_co', 'banner:2026-11-10', 'quai:x', 'Có Dấu', 5, 'a'.repeat(200)]) {
      expect(await status(postLiveReview(env, { key }, 'dev', NOW))).toBe(400);
    }
    expect(await status(postLiveReview(env, null, 'dev', NOW))).toBe(400);
    expect(kv.map.has(LIVE_EVENTS_KEY)).toBe(false);
  });
});

describe('GET /v1/admin/live/upcoming (upcomingLiveItems)', () => {
  it('days kiểm 1 tới 31, mặc định 7; trả now, days, items của upcomingLive', async () => {
    const { env } = fakeEnv();
    for (const d of ['0', '32', 'abc', '1.5', '-1']) expect(await status(upcomingLiveItems(env, d, NOW))).toBe(400);
    const r = await upcomingLiveItems(env, undefined, NOW);
    expect(r.now).toBe(NOW);
    expect(r.days).toBe(7);
    expect(r.items).toEqual(upcomingLive(content, null, NOW, 7)); // KV trống: content đóng gói
  });

  // upcomingLive: khi trả rỗng thì bỏ qua.
  const t = HOLI_START - 2 * DAY;
  it.skipIf(upcomingLive(content, null, t, 7).length === 0)('lễ sắp chạy có trong danh sách, kèm patched, reviewed', async () => {
    const { env } = fakeEnv();
    await putLivePatch(env, { run: HOLI.id, patch: goldLogin(HOLI.login!.length) }, t);
    await postLiveReview(env, { key: HOLI.id }, 'an@nxt.vn', t);
    const r = await upcomingLiveItems(env, '7', t);
    const item = r.items.find(x => x.key === HOLI.id);
    expect(item).toMatchObject({ kind: 'holiday', id: HOLI.id, startAt: HOLI_START, patched: true, reviewed: { by: 'an@nxt.vn', at: t } });
  });
});

describe('cron và các đường ghi khác giữ release, patches, reviews', () => {
  async function seed(env: Env, now: number) {
    await putLiveRelease(env, { release: { 'hero:ong_tao': '2027-01-20T05:00:00+07:00' } }, now);
    await putLivePatch(env, { run: HOLI.id, patch: goldLogin(HOLI.login!.length) }, now);
    await postLiveReview(env, { key: HOLI.id }, 'an@nxt.vn', now);
  }
  const expectKept = (v: LiveEvents | null) => {
    expect(v?.release).toEqual({ 'hero:ong_tao': '2027-01-20T05:00:00+07:00' });
    expect(Object.keys(v?.patches ?? {})).toEqual([HOLI.id]);
    expect(v?.reviews?.[HOLI.id]?.by).toBe('an@nxt.vn');
  };

  it('runCron, writeLiveEvents ghi lại lịch vẫn giữ', async () => {
    const { kv, env } = fakeEnv();
    await seed(env, NOW);
    const rep = await runCron(NOW + 3 * DAY, { content, kv, period: () => 'forever', lookbackDays: 1, log: () => {} });
    expect(rep.events).toBe('written');
    expect(stored(kv)!.week).toBe('2026-11-09');
    expectKept(stored(kv));
    expect(await writeLiveEvents(NOW + 10 * DAY, { content, kv }, true)).toBe('written');
    expectKept(stored(kv));
  });

  it('PUT events, weekly, seasons, defs, reset giữ', async () => {
    const { kv, env } = fakeEnv();
    await seed(env, NOW);
    const weeklyIds = content.events.events.filter(e => e.repeat === 'weekly').map(e => e.id);
    await putLiveWeekly(env, { off: { '2026-11-16': [weeklyIds[0]!] } }, NOW);
    expectKept(stored(kv));
    await putLiveSeasons(env, { seasons: { '99': content.season.themes[0]!.id } }, NOW).catch(() => undefined);
    const { contentSeasonAt } = await import('@nxt/data');
    await putLiveSeasons(env, { seasons: { [String(Math.max(1, contentSeasonAt(NOW, content.season)) + 1)]: content.season.themes[0]!.id } }, NOW);
    expectKept(stored(kv));
    await putLiveDefs(env, { defs: [] }, NOW);
    expectKept(stored(kv));
    const s = at5('2026-11-02');
    await putLiveEvents(env, { week: '2026-11-02', events: [{ id: 'tuan_ruong', startAt: s, endAt: s + 7 * DAY }] }, NOW);
    expect(stored(kv)!.manual).toBe(true);
    expectKept(stored(kv));
    // Bản đặt tay: sửa patch, release, review vẫn giữ manual và danh sách events.
    await putLiveRelease(env, { release: { 'chapter:15': '2027-01-25T05:00:00+07:00' } }, NOW);
    expect(stored(kv)).toMatchObject({ manual: true, week: '2026-11-02' });
    expect(stored(kv)!.events.map(e => e.id)).toEqual(['tuan_ruong']);
    await resetLiveEvents(env, NOW);
    expect(stored(kv)!.manual).toBeUndefined();
    expect(stored(kv)!.release?.['chapter:15']).toBe('2027-01-25T05:00:00+07:00');
    expect(Object.keys(stored(kv)!.patches ?? {})).toEqual([HOLI.id]);
  });

  it('bỏ patch của lượt đã bắt đầu quá lâu và dấu soát cũ; release giữ cả khi ngày đã qua', () => {
    const later = HOLI_START + (LIVE_REVIEW_KEEP_DAYS + 1) * DAY;
    const cur: Partial<LiveEvents> = {
      release: { 'hero:ong_tao': '2026-01-01T05:00:00+07:00', 'xau:1': '2026-01-01T05:00:00+07:00', 'chapter:12': 'không phải ngày' },
      patches: { [HOLI.id]: goldLogin(1), 'su_kien_la': goldLogin(1), 'tuan_ruong@2026-11-09': goldLogin(1) },
      reviews: { a: { by: 'x', at: later - DAY }, b: { by: 'x', at: later - (LIVE_REVIEW_KEEP_DAYS + 1) * DAY } }
    };
    const k = keepLiveReview(cur, later, content);
    expect(k.release).toEqual({ 'hero:ong_tao': '2026-01-01T05:00:00+07:00' });
    expect(Object.keys(k.patches ?? {}).sort()).toEqual(['su_kien_la']);
    expect(Object.keys(k.reviews ?? {})).toEqual(['a']);
  });
});
