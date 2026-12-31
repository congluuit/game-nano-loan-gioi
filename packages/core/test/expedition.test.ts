// Đi Công Tác: expedition_start, expedition_claim, expedition_claim_all, expedition_refresh,
// dev_set_expedition, expeditionView, nguồn "Đi lấy" expedition. Số liệu đọc từ ctx.content.expedition, không chép số của
// expeditions.json; lỗi chỉ so phần chữ cố định của reducer.
import { describe, expect, it } from 'vitest';
import { expeditionBoard, expeditionMatches, expeditionMission, expeditionReward, unlockData } from '@nxt/data';
import type { ExpeditionMissionDef } from '@nxt/data';
import { dayKey, expeditionSeed, expeditionView, factionLineupKey, heroAway, itemSources, lineupOf, makeCtx, withLineup } from '../src';
import type { Ctx, PlayerState } from '../src';
import { freshHero } from '../src/migrate';
import { expeditionRunId } from '../src/reducers/expedition';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const c = ctx.content;
const d = c.expedition;
const OPEN = unlockData.features.find(f => f.id === d.feature)!.stage;
const HOUR = 3600000;
const DAY = 86400000;
const GEM = 'kimcuong';
const dev = makeCtx(NOW, 42, true);
const later = (ms: number, base = NOW) => makeCtx(base + ms, 42);

/** Đã mở Đi Công Tác, sở hữu mọi tướng (đội Chiến dịch giữ đội mặc định). */
const base: PlayerState = {
  ...fresh,
  campaign: { ...fresh.campaign, cleared: OPEN },
  heroes: Object.fromEntries(c.heroOrder.map(id => [id, fresh.heroes[id] ?? freshHero(id)]))
};
const at = (cleared: number, s: PlayerState = base): PlayerState => ({ ...s, campaign: { ...s.campaign, cleared } });
const monthly = (s: PlayerState, until: number): PlayerState => ({ ...s, entitlements: { ...s.entitlements, monthlyCardUntil: until } });

const boardOf = (s: PlayerState, now = NOW) => expeditionView(s, { now, content: c }).board;
const missionOf = (s: PlayerState, offer: number, now = NOW): ExpeditionMissionDef => expeditionMission(boardOf(s, now)[offer]!.mission, d)!;
const matches = (m: ExpeditionMissionDef, id: string) => expeditionMatches(m.need, [id]) > 0;

/** Tướng rảnh: sở hữu, không đang đi, không ở đội hình nào. */
function freeHeroes(s: PlayerState): string[] {
  const busy = expeditionView(s, { now: NOW, content: c }).busy;
  return c.heroOrder.filter(id => s.heroes[id] && !busy[id] && !heroAway(s, id));
}

/** Chọn đủ tướng rảnh cho đơn: met true thì đủ need.count tướng khớp yêu cầu, false thì không tướng nào khớp. */
function pick(s: PlayerState, offer: number, met: boolean, now = NOW): string[] {
  const m = missionOf(s, offer, now);
  const free = freeHeroes(s);
  const hit = free.filter(id => matches(m, id)), miss = free.filter(id => !matches(m, id));
  const out = met ? [...hit.slice(0, m.need.count), ...miss.slice(0, m.heroes - m.need.count)] : miss.slice(0, m.heroes);
  if (out.length !== m.heroes) throw new Error(`Không đủ tướng cho đơn ${offer} (${m.id})`);
  return out;
}

function start(s: PlayerState, offer: number, met = false, cx: Ctx = ctx) {
  return mustOk(s, { kind: 'expedition_start', offer, heroes: pick(s, offer, met, cx.now) }, cx);
}

/** Gửi n đơn đầu bảng (không đủ yêu cầu). */
function startN(s: PlayerState, n: number, cx: Ctx = ctx): PlayerState {
  for (let i = 0; i < n; i++) s = start(s, i, false, cx).state;
  return s;
}

describe('expedition_start', () => {
  it('chưa mở thì từ chối, kể cả đổi đơn', () => {
    const s = at(OPEN - 1);
    expect(expeditionView(s, { now: NOW, content: c }).unlocked).toBe(false);
    expect(mustFail(s, { kind: 'expedition_start', offer: 0, heroes: pick(base, 0, false) }, ctx)).toMatch(/Mở ở ải/);
    expect(mustFail(s, { kind: 'expedition_refresh' }, ctx)).toMatch(/Mở ở ải/);
  });

  it('gửi đi: ghi lượt, đánh dấu đơn, chốt thưởng theo ải và yêu cầu, tướng thành đang đi', () => {
    for (const met of [false, true]) {
      const heroes = pick(base, 0, met);
      const r = mustOk(base, { kind: 'expedition_start', offer: 0, heroes }, ctx);
      const o = boardOf(base)[0]!;
      const m = missionOf(base, 0);
      const day = dayKey(NOW, c.economy.daily);
      const run = r.state.expeditions.runs[0]!;
      expect(run).toEqual({
        id: expeditionRunId(day, 0, 0), mission: m.id, offer: 0, heroes, hours: o.hours, startAt: NOW, endsAt: NOW + o.hours * HOUR,
        reward: expeditionReward(m, o.hours, OPEN, met, d), met
      });
      expect(r.result.meta).toEqual({ run: run.id, endsAt: run.endsAt, met });
      expect(r.result.reward).toEqual([]);
      expect(r.state.expeditions).toMatchObject({ day, refreshes: 0, taken: [0], done: 0 });
      for (const h of heroes) expect(heroAway(r.state, h)).toBe(true);
      const v = expeditionView(r.state, { now: NOW, content: c });
      expect(v.used).toBe(1);
      expect(v.ready).toBe(0);
      expect(v.board[0]!.taken).toBe(true);
      expect(v.away.sort()).toEqual([...heroes].sort());
      expect(v.runs[0]!.left).toBe(o.hours * HOUR);
    }
  });

  it('đủ yêu cầu thưởng lớn hơn không đủ (vàng)', () => {
    const gold = (s: PlayerState) => s.expeditions.runs[0]!.reward.find(x => x.item === 'vang')!.qty;
    expect(gold(start(base, 0, true).state)).toBeGreaterThan(gold(start(base, 0, false).state));
  });

  it('thưởng chốt theo ải đã qua lúc gửi', () => {
    const gold = (s: PlayerState) => s.expeditions.runs[0]!.reward.find(x => x.item === 'vang')!.qty;
    expect(gold(start(at(c.maxStage), 0).state)).toBeGreaterThan(gold(start(base, 0).state));
  });

  it('đơn không có trên bảng, đơn đã nhận thì từ chối', () => {
    const heroes = pick(base, 0, false);
    expect(mustFail(base, { kind: 'expedition_start', offer: d.board, heroes }, ctx)).toMatch(/Không có đơn/);
    expect(mustFail(base, { kind: 'expedition_start', offer: 0.5, heroes }, ctx)).toMatch(/Không có đơn/);
    expect(mustFail(base, { kind: 'expedition_start', offer: -1, heroes }, ctx)).toMatch(/Không có đơn/);
    const s = start(base, 0).state;
    expect(mustFail(s, { kind: 'expedition_start', offer: 0, heroes: freeHeroes(s).slice(0, heroes.length) }, ctx)).toMatch(/đã nhận/);
  });

  it('sai số tướng, tướng không sở hữu, tướng trùng thì từ chối', () => {
    const m = missionOf(base, 0);
    const free = freeHeroes(base);
    expect(mustFail(base, { kind: 'expedition_start', offer: 0, heroes: free.slice(0, m.heroes + 1) }, ctx)).toMatch(/cần đúng/);
    expect(mustFail(base, { kind: 'expedition_start', offer: 0, heroes: [] }, ctx)).toMatch(/cần đúng/);
    const ghost = [...free.slice(0, m.heroes - 1), 'khong_co_tuong'];
    expect(mustFail(base, { kind: 'expedition_start', offer: 0, heroes: ghost }, ctx)).toMatch(/Chưa sở hữu/);
    const notOwned = { ...base, heroes: Object.fromEntries(Object.entries(base.heroes).filter(([id]) => id !== free[0])) };
    expect(mustFail(notOwned, { kind: 'expedition_start', offer: 0, heroes: free.slice(0, m.heroes) }, ctx)).toMatch(/Chưa sở hữu/);
    if (m.heroes >= 2) {
      const dup = [...free.slice(0, m.heroes - 1), free[0]!];
      expect(mustFail(base, { kind: 'expedition_start', offer: 0, heroes: dup }, ctx)).toMatch(/hai lần/);
    }
  });

  it('tướng nằm trong đội hình (đội Chiến dịch, đội khác, Tháp Phe) thì từ chối', () => {
    const m = missionOf(base, 0);
    const rest = freeHeroes(base).slice(0, m.heroes - 1);
    const inCampaign = lineupOf(base, 'campaign')[0]!.heroId;
    expect(mustFail(base, { kind: 'expedition_start', offer: 0, heroes: [...rest, inCampaign] }, ctx)).toMatch(/đội Chiến dịch/);
    const h = freeHeroes(base).at(-1)!;
    const boss = withLineup(base, 'boss', [{ heroId: h, cell: 0 }]);
    expect(mustFail(boss, { kind: 'expedition_start', offer: 0, heroes: [...rest, h] }, ctx)).toMatch(/đội Săn Boss/);
    const faction = c.sim.heroes[h]!.faction;
    const tower = withLineup(base, factionLineupKey(faction), [{ heroId: h, cell: 0 }]);
    expect(mustFail(tower, { kind: 'expedition_start', offer: 0, heroes: [...rest, h] }, ctx)).toMatch(/Tháp Phe/);
    expect(expeditionView(tower, { now: NOW, content: c }).busy[h]).toBe(factionLineupKey(faction));
  });

  it('tướng đang đi thì từ chối gửi lần nữa và không vào được đội hình', () => {
    const s = start(base, 0).state;
    const away = s.expeditions.runs[0]!.heroes[0]!;
    const m = missionOf(s, 1);
    const heroes = [away, ...freeHeroes(s).slice(0, m.heroes - 1)];
    expect(mustFail(s, { kind: 'expedition_start', offer: 1, heroes }, ctx)).toMatch(/đang đi công tác/);
    expect(mustFail(s, { kind: 'place', heroId: away, cell: 0, lineup: 'tower' }, ctx)).toMatch(/đang đi công tác/);
  });

  it('hết ô thì từ chối; thẻ tháng còn hạn mở slotsMonthly ô, hết hạn về slots', () => {
    const full = startN(base, d.slots);
    expect(expeditionView(full, { now: NOW, content: c }).slots).toBe(d.slots);
    expect(mustFail(full, { kind: 'expedition_start', offer: d.slots, heroes: pick(full, d.slots, false) }, ctx)).toMatch(/Hết ô/);
    const card = monthly(base, NOW + DAY);
    expect(expeditionView(card, { now: NOW, content: c }).slots).toBe(d.slotsMonthly);
    const cardFull = startN(card, d.slotsMonthly);
    expect(cardFull.expeditions.runs).toHaveLength(d.slotsMonthly);
    if (d.slotsMonthly < d.board) {
      expect(mustFail(cardFull, { kind: 'expedition_start', offer: d.slotsMonthly, heroes: pick(cardFull, d.slotsMonthly, false) }, ctx)).toMatch(/Hết ô/);
    }
    expect(expeditionView(monthly(base, NOW), { now: NOW, content: c }).slots).toBe(d.slots);
  });
});

describe('expedition_claim, expedition_claim_all', () => {
  it('nhận sớm bị từ chối; đúng giờ cộng thưởng đã chốt, tướng hết đang đi, done tăng, sự kiện expedition_done', () => {
    const s = start(base, 0, true).state;
    const run = s.expeditions.runs[0]!;
    expect(mustFail(s, { kind: 'expedition_claim', run: run.id }, later(run.endsAt - NOW - 1))).toMatch(/chưa về/);
    expect(mustFail(s, { kind: 'expedition_claim', run: 'khong_co' }, ctx)).toMatch(/Không có lượt/);
    const r = mustOk(s, { kind: 'expedition_claim', run: run.id }, later(run.endsAt - NOW));
    expect(r.result.reward).toEqual(run.reward);
    for (const x of run.reward) expect(r.state.items[x.item] ?? 0).toBe((s.items[x.item] ?? 0) + x.qty);
    expect(r.state.expeditions.runs).toEqual([]);
    expect(r.state.expeditions.done).toBe(1);
    for (const h of run.heroes) expect(heroAway(r.state, h)).toBe(false);
    expect(r.result.meta).toEqual({ met: true });
    expect(r.result.events).toContainEqual({ type: 'expedition_done', n: 1, tags: { met: true } });
    expectNoNegative(r.state);
    // Nhận rồi thì không nhận lại; đơn vẫn đánh dấu đã nhận hôm nay.
    expect(mustFail(r.state, { kind: 'expedition_claim', run: run.id }, later(run.endsAt - NOW))).toMatch(/Không có lượt/);
    expect(r.state.expeditions.taken).toEqual([0]);
  });

  it('expedition_rush: Vé Công Tác cho lượt chưa về về ngay và nhận luôn; không vé, lượt đã về, lượt không có thì từ chối', () => {
    const s = start(base, 0, true).state;
    const run = s.expeditions.runs[0]!;
    const vé = d.rush.item;
    expect(c.items[vé]).toBeDefined();
    expect(mustFail(s, { kind: 'expedition_rush', run: run.id }, ctx)).toMatch(/Tiệm Tình Bạn/);
    const has = withItems(s, { [vé]: 2 });
    expect(mustFail(has, { kind: 'expedition_rush', run: 'khong_co' }, ctx)).toMatch(/Không có lượt/);
    expect(mustFail(has, { kind: 'expedition_rush', run: run.id }, later(run.endsAt - NOW))).toMatch(/đã về/);
    const r = mustOk(has, { kind: 'expedition_rush', run: run.id }, ctx);
    expect(r.result.reward).toEqual(run.reward);
    expect(r.result.cost).toEqual([{ item: vé, qty: 1 }]);
    expect(r.state.items[vé]).toBe(1);
    expect(r.state.expeditions.runs).toEqual([]);
    expect(r.state.expeditions.done).toBe(1);
    for (const h of run.heroes) expect(heroAway(r.state, h)).toBe(false);
    expect(r.result.events).toContainEqual({ type: 'expedition_done', n: 1, tags: { met: true } });
    expectNoNegative(r.state);
  });

  it('nhận hết: chỉ lượt đã về, không có lượt nào về thì từ chối', () => {
    const s = startN(base, d.slots);
    expect(mustFail(s, { kind: 'expedition_claim_all' }, ctx)).toMatch(/Chưa có lượt/);
    const ends = s.expeditions.runs.map(r => r.endsAt);
    const first = Math.min(...ends);
    const cx = later(first - NOW);
    const ready = s.expeditions.runs.filter(r => r.endsAt <= first);
    const r = mustOk(s, { kind: 'expedition_claim_all' }, cx);
    expect(r.result.meta).toEqual({ count: ready.length, met: 0 });
    expect(r.state.expeditions.runs).toHaveLength(d.slots - ready.length);
    expect(r.state.expeditions.done).toBe(ready.length);
    expect(r.result.events).toContainEqual({ type: 'expedition_done', n: ready.length, tags: { met: false } });
    const all = mustOk(s, { kind: 'expedition_claim_all' }, later(Math.max(...ends) - NOW));
    expect(all.state.expeditions.runs).toEqual([]);
    expect(all.result.meta).toEqual({ count: d.slots, met: 0 });
    const gold = s.expeditions.runs.reduce((n, x) => n + (x.reward.find(y => y.item === 'vang')?.qty ?? 0), 0);
    expect(all.state.items['vang']).toBe((s.items['vang'] ?? 0) + gold);
    expectNoNegative(all.state);
  });

  it('nhận xong thì ô trống, gửi tiếp được đơn còn lại', () => {
    const s = startN(base, d.slots);
    const after = later(Math.max(...s.expeditions.runs.map(r => r.endsAt)) - NOW);
    const claimed = mustOk(s, { kind: 'expedition_claim_all' }, after).state;
    if (d.board > d.slots) mustOk(claimed, { kind: 'expedition_start', offer: d.slots, heroes: pick(claimed, d.slots, false, after.now) }, after);
  });
});

describe('expedition_refresh', () => {
  it('miễn phí trước, rồi trả kim cương theo bảng, hết bảng thì hết lượt; lượt đang đi giữ nguyên; không âm', () => {
    let s = start(base, 0).state;
    const runs = s.expeditions.runs;
    const before = boardOf(s);
    for (let i = 0; i < d.refresh.free; i++) {
      const r = mustOk(s, { kind: 'expedition_refresh' }, ctx);
      expect(r.result.cost).toEqual([]);
      expect(r.result.meta).toEqual({ free: true, gem: 0 });
      expect(r.state.expeditions.refreshes).toBe(i + 1);
      expect(r.state.expeditions.taken).toEqual([]);
      expect(r.state.expeditions.runs).toEqual(runs);
      s = r.state;
    }
    expect(boardOf(s)).toEqual(expeditionBoard(expeditionSeed(s, dayKey(NOW, c.economy.daily), d.refresh.free), d).map((o, i) => expect.objectContaining({ index: i, mission: o.mission, hours: o.hours })));
    expect(boardOf(s).map(o => o.mission)).not.toEqual(before.map(o => o.mission));
    expect(expeditionView(s, { now: NOW, content: c }).refreshGem).toBe(d.refresh.gem[0] ?? null);
    const poor = withItems(s, { [GEM]: 0 });
    if (d.refresh.gem.length > 0) expect(mustFail(poor, { kind: 'expedition_refresh' }, ctx)).toMatch(/Không đủ kim cương/);
    const total = d.refresh.gem.reduce((a, b) => a + b, 0);
    s = withItems(s, { [GEM]: total });
    for (const gem of d.refresh.gem) {
      const r = mustOk(s, { kind: 'expedition_refresh' }, ctx);
      expect(r.result.cost).toEqual([{ item: GEM, qty: gem }]);
      expect(r.result.meta).toEqual({ free: false, gem });
      expect(r.state.items[GEM]).toBe((s.items[GEM] ?? 0) - gem);
      s = r.state;
    }
    expect(s.items[GEM]).toBe(0);
    expect(expeditionView(s, { now: NOW, content: c }).refreshGem).toBeNull();
    expect(mustFail(s, { kind: 'expedition_refresh' }, ctx)).toMatch(/Hết lượt đổi đơn/);
    expect(s.expeditions.runs).toEqual(runs);
    expectNoNegative(s);
  });

  it('đổi đơn rồi gửi: id lượt mang số lần đổi, đơn cùng chỉ số gửi lại được', () => {
    const s = start(base, 0).state;
    const r = mustOk(s, { kind: 'expedition_refresh' }, ctx).state;
    const again = start(r, 0).state;
    expect(again.expeditions.runs.map(x => x.id)).toEqual([
      expeditionRunId(dayKey(NOW, c.economy.daily), 0, 0), expeditionRunId(dayKey(NOW, c.economy.daily), 0, 1)
    ]);
  });
});

describe('sang ngày mới, dev_set_expedition', () => {
  it('ngày mới: bảng mới, đổi đơn miễn phí lại, lượt đang đi giữ nguyên và nhận được', () => {
    let s = start(base, 0).state;
    s = mustOk(s, { kind: 'expedition_refresh' }, ctx).state;
    const next = later(DAY);
    const v = expeditionView(s, { now: next.now, content: c });
    expect(v.board.every(o => !o.taken)).toBe(true);
    expect(v.refreshFree).toBe(d.refresh.free);
    expect(v.runs).toHaveLength(1);
    const r = start(s, 0, false, next);
    expect(r.state.expeditions).toMatchObject({ day: dayKey(next.now, c.economy.daily), refreshes: 0, taken: [0] });
    expect(r.state.expeditions.runs).toHaveLength(2);
    expect(mustOk(r.state, { kind: 'expedition_refresh' }, next).result.meta).toEqual({ free: true, gem: 0 });
    expect(mustOk(r.state, { kind: 'expedition_claim_all' }, next).result.meta).toMatchObject({ count: 1 });
  });

  it('dev: chỉ chạy ở bản dev; finish cho nhận ngay, resetDay xóa bảng hôm nay', () => {
    const s = startN(base, 2);
    expect(mustFail(s, { kind: 'dev_set_expedition', finish: true }, ctx)).toMatch(/bản dev/);
    const f = mustOk(s, { kind: 'dev_set_expedition', finish: true }, dev);
    expect(f.result.meta).toEqual({ runs: 2, ready: 2 });
    expect(mustOk(f.state, { kind: 'expedition_claim_all' }, ctx).result.meta).toEqual({ count: 2, met: 0 });
    const refreshed = mustOk(s, { kind: 'expedition_refresh' }, ctx).state;
    const reset = mustOk(refreshed, { kind: 'dev_set_expedition', resetDay: true }, dev).state;
    expect(reset.expeditions).toMatchObject({ day: '', refreshes: 0, taken: [], runs: s.expeditions.runs });
    // Bảng về như đầu ngày nhưng đơn đang đi (cùng id) vẫn không gửi lại được.
    expect(mustFail(reset, { kind: 'expedition_start', offer: 0, heroes: pick(reset, 0, false) }, ctx)).toMatch(/đã nhận/);
  });
});

describe('nguồn Đi lấy expedition', () => {
  it('vàng, kinh nghiệm: ngay sau treo máy; mọi vật phẩm thưởng mẫu có nguồn expedition', () => {
    for (const item of ['vang', 'kinhnghiem']) {
      const src = itemSources(item, base, c);
      const i = src.findIndex(x => x.kind === 'idle');
      expect(src[i + 1], item).toMatchObject({ kind: 'expedition', id: 'expedition', feature: d.feature, unlocked: true });
    }
    for (const m of d.missions) for (const r of m.perHour.items) {
      expect(itemSources(r.item, base, c).some(x => x.kind === 'expedition'), `${m.id} ${r.item}`).toBe(true);
    }
    expect(itemSources('vang', at(0), c).find(x => x.kind === 'expedition')!.unlocked).toBe(false);
  });
});
