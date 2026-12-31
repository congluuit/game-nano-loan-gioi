// Sự kiện ra mắt UR (ra_mat_ur) chỉ chạy ở tuần UR nổi bật lên Banner Tuần lần đầu (lịch có đè), chuỗi
// Nhập Môn 7 bước tuần tự (đếm chỉ bước đang làm, dừng ở target, nhận đúng bước, mảnh UR của lượt, lượt vừa hết trong graceDays).
// Đồng hồ chạy 12 tuần bằng ctx.now.
import { describe, expect, it } from 'vitest';
import { eventsData } from '@nxt/data';
import { activeEvents, eventsView, freshState, GAME_EVENTS, makeCtx, migrate } from '../src';
import type { Ctx, GameContent, GameEvent, PlayerState } from '../src';
import { isLaunchWeek, launchUrOfWeek, trackChain } from '../src/reducers/events-chain';
import { trackEventPoints } from '../src/reducers/events';
import { mustFail, mustOk } from './helpers';

const DAY = 24 * 3600_000;
const WEEK = 7 * DAY;
const ID = 'ra_mat_ur';
const vn = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+07:00`);
/** Trưa thứ Ba tuần thứ k kể từ 2026-11-16 (k = -1 là tuần 09/11). */
const at = (k: number, extra = 0) => vn('2026-11-17') + k * WEEK + extra;
const monday = (k: number) => new Date(Date.parse('2026-11-16T00:00:00Z') + k * WEEK).toISOString().slice(0, 10);

const base = makeCtx(0).content;
const rotation = base.gacha.weekly!.rotation;
const urOf = (k: number) => rotation[k % rotation.length]!.ur;
const def = eventsData.events.find(e => e.id === ID)!;
const steps = def.chain!.steps;

const ctxAt = (now: number, content?: GameContent): Ctx => {
  const x = makeCtx(now, 42, false);
  return content ? { ...x, content } : x;
};
const withOverrides = (overrides: Record<string, { ur: string; ssr: string }>): GameContent => ({
  ...base, gacha: { ...base.gacha, weekly: { ...base.gacha.weekly!, overrides } }
});
function player(now: number, cleared = 250): PlayerState { // Qua ải 240 để mở Banner Tuần
  const s = freshState(now);
  return { ...s, campaign: { ...s.campaign, cleared } };
}
const ev = (type: GameEvent['type'], n: number, tags?: GameEvent['tags']): GameEvent => ({ type, n, ...(tags ? { tags } : {}) });
/** GameEvent làm bước i (n lượng, đủ filter của bước; '{featured}' thay bằng UR của tuần k, mặc định tuần 0). */
const evFor = (i: number, n: number, k = 0) => {
  const f = steps[i]!.filter;
  const tags = f ? Object.fromEntries(Object.entries(f).map(([key, v]) => [key, v === '{featured}' ? urOf(k) : v])) : undefined;
  return ev(steps[i]!.event as GameEvent['type'], n, tags);
};
const chainOf = (s: PlayerState, key = ID) => s.events[key]?.chain;
const claim = (index: number) => ({ kind: 'event_claim' as const, event: ID, index, step: true });
const launchRun = (now: number, content = base) => activeEvents(now, content).find(r => r.def.id === ID);

/** Làm xong rồi nhận các bước 0 tới upto - 1 ở thời điểm now. */
function doSteps(s: PlayerState, upto: number, now: number): PlayerState {
  const ctx = ctxAt(now);
  for (let i = 0; i < upto; i++) {
    s = trackChain(s, [evFor(i, steps[i]!.target)], ctx);
    s = mustOk(s, claim(i), ctx).state;
  }
  return s;
}

describe('dữ liệu ra_mat_ur', () => {
  it('mẫu repeat weekly, weeklyBanner, launch, 7 bước, loại sự kiện có thật, mảnh UR cả chuỗi không quá 10', () => {
    expect(def.repeat).toBe('weekly');
    expect(def.weeklyBanner).toBe(true);
    expect(def.launch).toBe(true);
    expect(def.from).toBe('2026-11-16');
    expect(steps).toHaveLength(7);
    for (const s of steps) expect(GAME_EVENTS, s.event).toContain(s.event);
    const shards = steps.reduce((t, s) => t + (s.featuredShards ?? 0), 0);
    expect(shards).toBeGreaterThan(0);
    expect(shards).toBeLessThanOrEqual(10);
  });
});

describe('bước Xem UR trong Thiên Thư Lục', () => {
  const now = at(0);
  const ctx = ctxAt(now);
  const i = steps.findIndex(x => x.event === 'codex_viewed');
  const toStep = () => doSteps(player(now), i, now);

  it('bước 4 là codex_viewed lọc heroId theo UR của lượt, đi tới Thiên Thư Lục', () => {
    expect(i).toBe(3);
    expect(steps[i]!.filter).toEqual({ heroId: '{featured}' });
    expect(steps[i]!.goto).toBe('codex');
    expect(steps.some(x => x.event === 'hero_leveled')).toBe(false);
  });

  it('client_event codex_viewed với UR của lượt thì đủ bước, tướng khác không tính', () => {
    let s = toStep();
    const other = Object.keys(base.sim.heroes).find(id => id !== urOf(0))!;
    s = mustOk(s, { kind: 'client_event', event: 'codex_viewed', heroId: other }, ctx).state;
    expect(chainOf(s)).toEqual({ step: i, n: 0 });
    const r = mustOk(s, { kind: 'client_event', event: 'codex_viewed', heroId: urOf(0) }, ctx);
    expect(r.result.events).toContainEqual({ type: 'codex_viewed', n: 1, tags: { heroId: urOf(0) } });
    expect(chainOf(r.state)).toEqual({ step: i, n: 1 });
    expect(mustOk(r.state, claim(i), ctx).state.events[ID]?.chain).toEqual({ step: i + 1, n: 0 });
    // Tuần sau UR khác: xem UR tuần 0 không còn tính cho lượt mới.
    const later = mustOk(doSteps(player(at(1)), i, at(1)), { kind: 'client_event', event: 'codex_viewed', heroId: urOf(0) }, ctxAt(at(1)));
    expect(chainOf(later.state)).toEqual({ step: i, n: 0 });
  });

  it('client_event codex_viewed cần heroId có thật; loại khác không nhận heroId', () => {
    const s = player(now);
    expect(mustFail(s, { kind: 'client_event', event: 'codex_viewed' }, ctx)).toContain('Không có tướng');
    expect(mustFail(s, { kind: 'client_event', event: 'codex_viewed', heroId: 'khong_co' }, ctx)).toContain('Không có tướng');
    expect(mustFail(s, { kind: 'client_event', event: 'clip_exported', heroId: urOf(0) }, ctx)).toContain('không kèm tướng');
    expect(GAME_EVENTS).toContain('codex_viewed');
  });
});

describe('tuần ra mắt qua 12 tuần', () => {
  it('tuần 09/11 không có; 16/11 tới 18/01 mỗi tuần một lượt với đúng UR; tuần 11 trở đi UR lặp lại thì không có', () => {
    expect(launchRun(at(-1))).toBeUndefined();
    for (let k = 0; k < 10; k++) {
      const now = at(k);
      const r = launchRun(now);
      expect(r?.run, monday(k)).toBe(`${ID}@${monday(k)}`);
      expect(launchUrOfWeek(monday(k), base)).toBe(urOf(k));
      const view = eventsView(player(now), { now, content: base });
      const rv = view.runs.find(x => x.def.id === ID)!;
      expect(rv.featured).toBe(urOf(k));
      expect(rv.chain?.steps).toHaveLength(7);
      expect(rv.chain?.current).toBe(0);
    }
    expect(monday(9)).toBe('2027-01-18');
    for (const k of [10, 11]) {
      expect(launchRun(at(k)), monday(k)).toBeUndefined();
      expect(isLaunchWeek(monday(k), base)).toBe(false);
    }
    // Lịch xa hơn (vài năm) vẫn không có tuần ra mắt khi không có UR mới.
    expect(isLaunchWeek(monday(150), base)).toBe(false);
  });

  it('đè lịch: UR mới chưa từng lên banner có lượt ra mắt; UR đã lên rồi thì tuần gốc của nó mất lượt', () => {
    const fresh = Object.keys(base.sim.heroes).find(id => base.sim.heroes[id]!.rarity === 'UR' && !rotation.some(s => s.ur === id));
    const ssr = rotation[0]!.ssr;
    if (fresh) {
      const content = withOverrides({ [monday(11)]: { ur: fresh, ssr } });
      expect(launchRun(at(11), content)?.run).toBe(`${ID}@${monday(11)}`);
      expect(launchRun(at(10), content)).toBeUndefined();
    }
    // Đưa UR của tuần 5 lên tuần 2: tuần 2 là ra mắt UR đó, tuần 5 không; UR gốc của tuần 2 ra mắt muộn ở tuần 12.
    const content = withOverrides({ [monday(2)]: { ur: urOf(5), ssr } });
    expect(launchUrOfWeek(monday(2), content)).toBe(urOf(5));
    expect(launchRun(at(5), content)).toBeUndefined();
    expect(launchRun(at(12), content)?.run).toBe(`${ID}@${monday(12)}`);
    const v = eventsView(player(at(12)), { now: at(12), content });
    expect(v.runs.find(x => x.def.id === ID)?.featured).toBe(urOf(2));
    // Lịch gốc không bị cache của lịch đè làm lệch.
    expect(launchRun(at(5))?.run).toBe(`${ID}@${monday(5)}`);
    expect(launchRun(at(12))).toBeUndefined();
  });

  it('ô đè hỏng (không phải UR) bị bỏ, tuần đó theo lịch gốc', () => {
    const content = withOverrides({ [monday(3)]: { ur: rotation[0]!.ssr, ssr: rotation[0]!.ssr } });
    expect(launchUrOfWeek(monday(3), content)).toBe(urOf(3));
  });

  it('admin tắt ra_mat_ur ở một tuần (events.off) thì tuần đó không có lượt', () => {
    const content: GameContent = { ...base, events: { ...base.events, off: { [monday(1)]: [ID] } } };
    expect(launchRun(at(1), content)).toBeUndefined();
    expect(launchRun(at(2), content)).toBeDefined();
  });
});

describe('chuỗi Nhập Môn', () => {
  const now = at(0);
  const ctx = ctxAt(now);

  it('chỉ bước đang làm được đếm, đếm dừng ở target, không tràn sang bước sau', () => {
    let s = player(now);
    // Việc của bước sau chưa được đếm.
    s = trackChain(s, [evFor(1, 5), evFor(2, 5)], ctx);
    expect(chainOf(s)).toBeUndefined();
    s = trackChain(s, [evFor(0, 4)], ctx);
    expect(chainOf(s)).toEqual({ step: 0, n: 4 });
    s = trackChain(s, [evFor(0, steps[0]!.target + 25)], ctx);
    expect(chainOf(s)).toEqual({ step: 0, n: steps[0]!.target });
    // Quay banner khác không tính.
    const other = trackChain(player(now), [ev('gacha_pulled', 10, { banner: 'thienthu' })], ctx);
    expect(chainOf(other)).toBeUndefined();
    // Không có gì đổi thì trả đúng state vào.
    expect(trackChain(s, [evFor(0, 3)], ctx)).toBe(s);
  });

  it('nhận đúng bước đang làm khi đủ target, không nhảy bước, không nhận lại; sang bước sau đếm 0', () => {
    let s = player(now);
    expect(mustFail(s, claim(0), ctx)).toContain('Chưa xong');
    s = trackChain(s, [evFor(0, steps[0]!.target)], ctx);
    expect(mustFail(s, claim(1), ctx)).toContain('bước 1');
    expect(mustFail(s, claim(7), ctx)).toContain('không có bước');
    const r = mustOk(s, claim(0), ctx);
    expect(r.result.reward).toEqual(expect.arrayContaining(steps[0]!.reward));
    expect(r.result.meta).toMatchObject({ event: ID, index: 0, step: true });
    s = r.state;
    expect(chainOf(s)).toEqual({ step: 1, n: 0 });
    expect(mustFail(s, claim(0), ctx)).toContain('nhận rồi');
    // Việc bước 0 làm tiếp không tràn sang bước 1.
    s = trackChain(s, [evFor(0, 10)], ctx);
    expect(chainOf(s)).toEqual({ step: 1, n: 0 });
  });

  it('bước có mảnh UR cộng mảnh UR nổi bật của lượt, meta featured; đi hết 7 bước', () => {
    let s = player(now);
    const shard = `manh_${urOf(0)}`;
    let total = 0;
    for (let i = 0; i < steps.length; i++) {
      s = trackChain(s, [evFor(i, steps[i]!.target)], ctx);
      const view = eventsView(s, { now, content: base }).runs.find(x => x.def.id === ID)!;
      expect(view.chain?.canClaim).toBe(true);
      expect(view.claimable).toBeGreaterThanOrEqual(1);
      const r = mustOk(s, claim(i), ctx);
      const got = r.result.reward.find(x => x.item === shard)?.qty ?? 0;
      expect(got).toBe(steps[i]!.featuredShards ?? 0);
      if (steps[i]!.featuredShards) expect(r.result.meta?.['featured']).toBe(urOf(0));
      total += got;
      s = r.state;
    }
    expect(total).toBe(steps.reduce((t, x) => t + (x.featuredShards ?? 0), 0));
    expect(chainOf(s)).toEqual({ step: steps.length, n: 0 });
    const view = eventsView(s, { now, content: base }).runs.find(x => x.def.id === ID)!;
    expect(view.chain?.current).toBe(steps.length);
    expect(view.chain?.canClaim).toBe(false);
    expect(view.chain?.steps.every(x => x.done)).toBe(true);
    expect(mustFail(s, claim(6), ctx)).toContain('xong hết');
    expect(trackChain(s, [evFor(0, 50)], ctx)).toBe(s);
  });

  it('máy chủ còn khóa UR: đi hết 7 bước không kẹt, bước có mảnh UR chỉ nhận phần thưởng khác', () => {
    const locked: Ctx = { ...ctx, ext: { server: { id: 's1', urOpenAt: now + WEEK } } };
    let s = player(now);
    for (let i = 0; i < steps.length; i++) {
      s = trackChain(s, [evFor(i, steps[i]!.target)], locked);
      const view = eventsView(s, { now, content: base, ext: locked.ext }).runs.find(x => x.def.id === ID)!;
      expect(view.chain?.canClaim).toBe(true);
      expect(view.chain?.steps[i]!.resolved.some(x => x.item.startsWith('manh_'))).toBe(false);
      const r = mustOk(s, claim(i), locked);
      expect(r.result.reward.some(x => x.item.startsWith('manh_'))).toBe(false);
      expect(r.result.reward.length).toBeGreaterThan(0);
      expect(r.result.meta?.['featured']).toBeUndefined();
      s = r.state;
    }
    expect(chainOf(s)).toEqual({ step: steps.length, n: 0 });
  });

  it('chưa mở Chiêu Mộ thì không đếm, không nhận, thẻ hiện mờ (locked)', () => {
    const s = player(now, 3);
    expect(trackChain(s, [evFor(0, 20)], ctx)).toBe(s);
    expect(mustFail(s, claim(0), ctx)).toContain('chưa mở');
    const run = eventsView(s, { now, content: base }).runs.find(x => x.def.id === ID)!;
    expect(run.locked).toBeTruthy();
    expect(run.claimable).toBe(0);
  });

  it('chuỗi theo lượt: tuần sau là lượt mới (UR mới), làm lại từ bước 0', () => {
    const s = doSteps(player(now), 3, now);
    const v1 = eventsView(s, { now: at(1), content: base }).runs.find(x => x.def.id === ID && x.live)!;
    expect(v1.run).toBe(`${ID}@${monday(1)}`);
    expect(v1.featured).toBe(urOf(1));
    expect(v1.chain?.current).toBe(0);
  });

  it('bước đủ target ở lượt vừa hết nhận được trong graceDays, kể cả khi lượt mới đã ghi tiến độ; quá hạn thì dọn', () => {
    let s = doSteps(player(now), 2, now);
    s = trackChain(s, [evFor(2, steps[2]!.target)], ctx);
    expect(chainOf(s)).toEqual({ step: 2, n: steps[2]!.target });
    // Thứ Hai tuần sau 08:00: lượt mới chạy, lượt cũ còn trong grace.
    const t1 = vn(monday(1), '08:00');
    const c1 = ctxAt(t1);
    s = trackChain(s, [evFor(0, 4)], c1);
    expect(s.events[ID]?.run).toBe(`${ID}@${monday(1)}`);
    expect(chainOf(s)).toEqual({ step: 0, n: 4 });
    expect(s.events[`${ID}~prev`]?.run).toBe(`${ID}@${monday(0)}`);
    // Lượt mới chưa đủ, bước 2 lượt cũ đủ: nhận index 2 rơi vào lượt cũ, mảnh UR của tuần cũ.
    const r = mustOk(s, claim(2), c1);
    expect(r.result.meta?.['featured']).toBe(urOf(0));
    expect(r.state.events[`${ID}~prev`]?.chain).toEqual({ step: 3, n: 0 });
    expect(chainOf(r.state)).toEqual({ step: 0, n: 4 });
    // Lượt cũ không còn đếm được.
    const after = trackChain(r.state, [evFor(3, 50)], c1);
    expect(after.events[`${ID}~prev`]?.chain).toEqual({ step: 3, n: 0 });
    // Quá grace: lượt cũ không nhận được nữa và bị dọn.
    const t2 = vn(monday(1), '06:00') + DAY;
    let old = doSteps(player(now), 0, now);
    old = trackChain(old, [evFor(0, steps[0]!.target)], ctx);
    expect(mustFail(old, claim(0), ctxAt(t2))).toContain('Chưa xong');
    const cleaned = trackEventPoints(old, [], ctxAt(t2));
    expect(cleaned.events[ID]).toBeUndefined();
  });

  it('lượt vừa hết không có lượt mới (tuần 11 không ra mắt) vẫn nhận trong grace', () => {
    const t = at(9);
    let s = trackChain(player(t), [evFor(0, steps[0]!.target)], ctxAt(t));
    const t1 = vn(monday(10), '08:00');
    expect(launchRun(t1)).toBeUndefined();
    const r = mustOk(s, claim(0), ctxAt(t1));
    expect(r.state.events[ID]?.chain).toEqual({ step: 1, n: 0 });
    s = trackChain(r.state, [evFor(1, 50)], ctxAt(t1));
    expect(s.events[ID]?.chain).toEqual({ step: 1, n: 0 });
  });

  it('migrate giữ EventProgress.chain', () => {
    const s = doSteps(player(now), 2, now);
    const t = trackChain(s, [evFor(2, 2)], ctx);
    const m = migrate(JSON.parse(JSON.stringify(t)), now);
    expect(m.events[ID]?.chain).toEqual({ step: 2, n: 2 });
    expect(m.events[ID]?.run).toBe(`${ID}@${monday(0)}`);
  });
});
