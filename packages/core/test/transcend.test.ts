// Siêu Việt: lệnh transcend, transcendStatus, đầu vào trận (heroInput) và kiểm progression.json.
// Số liệu đọc từ ctx.content.progression, không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { itemOrder, mergeReward, progression, validateProgression } from '@nxt/data';
import type { ProgressionData, Reward } from '@nxt/data';
import { eventsOf, heroInput, transcendStatus } from '../src';
import type { HeroState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, setup } from './helpers';

const { state: fresh, ctx } = setup();
const C = ctx.content;
const P = C.progression;
const T = P.transcend;

const LU = 'lu_bo';
const byRarity = (r: string) => C.heroOrder.find(id => C.sim.heroes[id]!.rarity === r && !C.sim.heroes[id]!.monster)!;
const SR = byRarity('SR');
const R = byRarity('R');

const hero = (h: Partial<HeroState>): HeroState => ({ level: 1, star: T.star, awakened: false, transcend: 0, equip: [], artifactLv: 0, ...h });
const toItems = (cost: Reward) => Object.fromEntries(mergeReward(cost).map(c => [c.item, c.qty]));
/** Tổng chi phí từ bậc from lên bậc to. */
const costBetween = (from: number, to: number) => mergeReward(T.cost.slice(from, to).flat());

function save(opts: { heroes?: Record<string, Partial<HeroState>>; items?: Record<string, number> } = {}): PlayerState {
  const heroes: Record<string, HeroState> = {};
  for (const [id, h] of Object.entries(opts.heroes ?? { [LU]: {} })) heroes[id] = hero(h);
  return { ...fresh, heroes, items: { ...opts.items } };
}

describe('lệnh transcend', () => {
  it('SSR đủ sao lên một bậc, tiêu đúng cost[bậc], meta level, sự kiện hero_transcended', () => {
    const s = save({ items: toItems(T.cost[0]!) });
    const r = mustOk(s, { kind: 'transcend', heroId: LU }, ctx);
    expect(r.state.heroes[LU]!.transcend).toBe(1);
    expect(r.result.cost).toEqual(mergeReward(T.cost[0]!));
    expect(r.result.reward).toEqual([]);
    expect(r.result.meta).toEqual({ level: 1 });
    for (const c of T.cost[0]!) expect(r.state.items[c.item] ?? 0).toBe(0);
    expectNoNegative(r.state);
    const ev = eventsOf({ kind: 'transcend', heroId: LU }, s, r.state, r.result, C);
    expect(ev.find(e => e.type === 'hero_transcended')).toMatchObject({ n: 1, tags: { heroId: LU, level: 1 } });
  });

  it('lên lần lượt tới max với đủ tài nguyên, rồi báo tối đa; không âm, thừa giữ nguyên', () => {
    const extra = 3;
    const items = toItems(costBetween(0, T.max));
    for (const k of Object.keys(items)) items[k]! += extra;
    let s = save({ items });
    for (let lv = 1; lv <= T.max; lv++) {
      const r = mustOk(s, { kind: 'transcend', heroId: LU }, ctx);
      expect(r.result.meta).toEqual({ level: lv });
      s = r.state;
      expectNoNegative(s);
    }
    expect(s.heroes[LU]!.transcend).toBe(T.max);
    for (const k of Object.keys(items)) expect(s.items[k]).toBe(extra);
    expect(mustFail(s, { kind: 'transcend', heroId: LU }, ctx)).toMatch(/tối đa/);
    const st = transcendStatus(s, LU, C)!;
    expect(st).toMatchObject({ level: T.max, cost: null, canPay: false, nextMult: null, block: 'Đã tối đa' });
    expect(st.mult).toBe(P.transcendMult[T.max]);
  });

  it('thiếu sao: từ chối, ghi số sao cần', () => {
    const s = save({ heroes: { [LU]: { star: T.star - 1 } }, items: toItems(T.cost[0]!) });
    expect(mustFail(s, { kind: 'transcend', heroId: LU }, ctx)).toMatch(new RegExp(`Cần ${T.star} sao`));
    expect(transcendStatus(s, LU, C)!.block).toBe(`Cần ${T.star} sao`);
  });

  it('không phải SSR hay chưa sở hữu: từ chối', () => {
    for (const id of [SR, R]) {
      const s = save({ heroes: { [id]: { star: T.star } }, items: toItems(T.cost[0]!) });
      expect(mustFail(s, { kind: 'transcend', heroId: id }, ctx)).toMatch(/không phải SSR/);
      expect(transcendStatus(s, id, C)!.eligible).toBe(false);
    }
    const none = save({ heroes: {}, items: toItems(T.cost[0]!) });
    expect(mustFail(none, { kind: 'transcend', heroId: LU }, ctx)).toMatch(/Chưa sở hữu/);
    expect(mustFail(none, { kind: 'transcend', heroId: 'khong_co' }, ctx)).toMatch(/Không có tướng/);
  });

  it('thiếu tài nguyên: từ chối, ghi từng món cần và có, state không đổi', () => {
    const items = toItems(T.cost[0]!);
    const [first] = mergeReward(T.cost[0]!);
    items[first!.item] = first!.qty - 1;
    const s = save({ items });
    const err = mustFail(s, { kind: 'transcend', heroId: LU }, ctx);
    expect(err).toMatch(/Không đủ/);
    expect(err).toContain(`cần ${first!.qty}, có ${first!.qty - 1}`);
    expect(transcendStatus(s, LU, C)).toMatchObject({ canPay: false, block: '' });
    expect(mustFail(save(), { kind: 'transcend', heroId: LU }, ctx)).toMatch(/Không đủ/);
  });
});

describe('transcendStatus và đầu vào trận', () => {
  it('bậc 0: chi phí bậc 1, hệ số 1 và bậc kế, chiêu chưa mở; bậc mở chiêu thì mở', () => {
    const st = transcendStatus(save(), LU, C)!;
    expect(st).toMatchObject({ level: 0, max: T.max, eligible: true, star: T.star, block: '', canPay: false, mult: 1 });
    expect(st.cost).toEqual(T.cost[0]);
    expect(st.nextMult).toBe(P.transcendMult[1]);
    expect(st.skillOpen).toBe(false);
    const unlock = P.transcendSkill!.unlock;
    const open = transcendStatus(save({ heroes: { [LU]: { transcend: unlock } } }), LU, C)!;
    expect(open.skillUnlock).toBe(unlock);
    expect(open.skillOpen).toBe(!!C.sim.heroes[LU]!.transcend);
  });

  it('heroInput mang bậc Siêu Việt vào UnitInput (sim nhân transcendMult và mở chiêu)', () => {
    const s = save({ heroes: { [LU]: { transcend: 2 } } });
    expect(heroInput(s, LU, 4, C)!.transcend).toBe(2);
  });
});

describe('progression.json phần Siêu Việt', () => {
  it('hợp lệ: chi phí đủ bậc, vật phẩm có thật, hệ số tăng, chiêu mở trong miền', () => {
    expect(validateProgression(progression, itemOrder)).toEqual([]);
    expect(T.cost).toHaveLength(T.max);
    expect(P.transcendMult).toHaveLength(T.max + 1);
    expect(T.star).toBe(P.starMax.SSR);
  });

  it('bắt lỗi dữ liệu Siêu Việt', () => {
    const bad = (t: Partial<ProgressionData>) => validateProgression({ ...progression, ...t }, itemOrder);
    expect(bad({ transcend: { ...T, cost: T.cost.slice(1) } }).join()).toMatch(/transcend.cost cần/);
    expect(bad({ transcend: { ...T, cost: [[{ item: 'khong_co', qty: 1 }], ...T.cost.slice(1)] } }).join()).toMatch(/không có vật phẩm khong_co/);
    expect(bad({ transcend: { ...T, cost: [[{ item: 'vang', qty: -1 }], ...T.cost.slice(1)] } }).join()).toMatch(/nguyên dương/);
    expect(bad({ transcend: { ...T, star: 11 } }).join()).toMatch(/transcend.star/);
    expect(bad({ transcendMult: [1, 1.1] }).join()).toMatch(/transcendMult cần/);
    expect(bad({ transcendMult: [1, 1.2, 1.1, 1.3, 1.4, 1.5] }).join()).toMatch(/transcendMult phải tăng/);
    expect(bad({ transcendSkill: { unlock: 0, cooldown: 0, first: -1 } }).join()).toMatch(/unlock.*cooldown.*first/);
  });

  it('kinh tế: người đánh Đấu trường đều tay (Bạch Kim) lên Siêu Việt 1 trong 1 đến 2 mùa', () => {
    const a = C.arena;
    const qty = (r: Reward) => r.filter(x => x.item === 'tinh_sieuviet').reduce((n, x) => n + x.qty, 0);
    const shop = C.shops.shops.find(s => s.id === 'danh_vong')!;
    const weekly = shop.pool.filter(g => g.item === 'tinh_sieuviet').reduce((n, g) => n + g.qty * (g.limit || 1), 0);
    expect(weekly).toBeGreaterThan(0);
    const perSeason = (rank: string) => weekly * a.seasonWeeks + qty(a.season.rewards[rank] ?? []);
    const need = qty(T.cost[0]!);
    const seasons = need / perSeason('bachkim');
    expect(seasons).toBeGreaterThanOrEqual(1);
    expect(seasons).toBeLessThanOrEqual(2);
    // Hạng cao hơn có nhiều hơn, hạng thấp không có.
    expect(qty(a.season.rewards['kimcuong']!)).toBeGreaterThan(qty(a.season.rewards['bachkim']!));
    expect(qty(a.season.rewards['thienthu']!)).toBeGreaterThan(qty(a.season.rewards['kimcuong']!));
    expect(qty(a.season.rewards['dong']!)).toBe(0);
  });
});
