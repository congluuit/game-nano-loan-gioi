// Linh Thú: 7 lệnh pet_*, petView, petHatchInfo, petNestInfo, lực chiến đội. Số đọc từ petData của @nxt/data (task
// data-pet chốt số), không chép số trong JSON.
import { describe, expect, it } from 'vitest';
import { mergeReward, petData, petHatchTable, petLevelCap, petLevelCost, petNestFood, petPower, petShardItem, petStarCost } from '@nxt/data';
import type { Reward } from '@nxt/data';
import { arenaPower, battleInputFor, makeCtx, petHatchInfo, petList, petNestInfo, petView, teamPetPower } from '../src';
import type { PetsState, PlayerState } from '../src';
import { NOW, expectNoNegative, mustFail, mustOk, setup } from './helpers';

const { state: base, ctx } = setup();
const C = ctx.content;
const D = petData;
const featureStage = C.unlocks.features.find(f => f.id === D.feature)!.stage;
const [A, B] = D.order as [string, string];
const FOOD = D.levelCost.food;
const EGG = D.hatch.egg;
const GEM = 'kimcuong';
const HOUR = 3600000;

function save(opts: { cleared?: number; pets?: PetsState; items?: Record<string, number> } = {}): PlayerState {
  const s: PlayerState = { ...base, items: { ...(opts.items ?? {}) }, campaign: { ...base.campaign, cleared: opts.cleared ?? featureStage } };
  return opts.pets ? { ...s, pets: opts.pets } : s;
}
const owning = (level = 1, star = 1, extra: Partial<PetsState> = {}): PetsState => ({ owned: { [A]: { level, star } }, active: A, starter: true, nestAt: NOW, ...extra });
const toItems = (r: Reward) => Object.fromEntries(mergeReward(r).map(x => [x.item, x.qty]));
const costRange = (a: number, b: number): Reward => mergeReward(Array.from({ length: b - a }, (_, i) => petLevelCost(a + i + 1)).flat());

describe('khóa tính năng và id', () => {
  it('mọi lệnh từ chối khi chưa mở tính năng', () => {
    const s = save({ cleared: featureStage - 1, pets: owning(), items: { [FOOD]: 9999, vang: 1e7, [EGG]: 10, [GEM]: 1e5, [petShardItem(A)]: 999, [petShardItem(B)]: 999 } });
    const t = (cmd: Parameters<typeof mustFail>[1]) => expect(mustFail(s, cmd, ctx)).toMatch(/Mở ở ải/);
    t({ kind: 'pet_starter', petId: A });
    t({ kind: 'pet_unlock', petId: B });
    t({ kind: 'pet_level_up', petId: A });
    t({ kind: 'pet_star_up', petId: A });
    t({ kind: 'pet_equip', petId: null });
    t({ kind: 'pet_hatch', count: 1 });
    t({ kind: 'pet_collect' });
  });

  it('id sai bị từ chối', () => {
    const s = save({ pets: owning(), items: { [petShardItem(A)]: 999 } });
    for (const cmd of [
      { kind: 'pet_starter', petId: 'khong_co' }, { kind: 'pet_unlock', petId: 'khong_co' }, { kind: 'pet_level_up', petId: 'khong_co' },
      { kind: 'pet_star_up', petId: 'khong_co' }, { kind: 'pet_equip', petId: 'khong_co' }
    ] as const) expect(mustFail(s, cmd, ctx)).toMatch(/Không có Linh Thú/);
  });
});

describe('pet_starter', () => {
  it('nhận một lần, thành con đang mang, ổ bắt đầu tính', () => {
    const r = mustOk(save(), { kind: 'pet_starter', petId: B }, ctx);
    const p = r.state.pets!;
    expect(p.owned[B]).toEqual({ level: D.starter.level, star: D.starter.star });
    expect(p.active).toBe(B);
    expect(p.starter).toBe(true);
    expect(p.nestAt).toBe(NOW);
    expect(r.result.cost).toEqual([]);
    expect(mustFail(r.state, { kind: 'pet_starter', petId: A }, ctx)).toMatch(/Đã nhận/);
  });

  it('đã có con (mở bằng mảnh) thì không nhận được nữa', () => {
    expect(mustFail(save({ pets: { owned: { [A]: { level: 1, star: 1 } } } }), { kind: 'pet_starter', petId: B }, ctx)).toMatch(/Đã nhận/);
  });
});

describe('pet_unlock', () => {
  it('trừ đúng unlockShards, con mới cấp 1 sao 1, mang luôn khi chưa từng mang', () => {
    const r = mustOk(save({ items: { [petShardItem(B)]: D.unlockShards + 3 } }), { kind: 'pet_unlock', petId: B }, ctx);
    expect(r.state.items[petShardItem(B)]).toBe(3);
    expect(r.state.pets!.owned[B]).toEqual({ level: 1, star: 1 });
    expect(r.state.pets!.active).toBe(B);
    expect(r.state.pets!.nestAt).toBe(NOW);
    expect(r.result.cost).toEqual([{ item: petShardItem(B), qty: D.unlockShards }]);
  });

  it('không đổi con đang mang, kể cả khi người chơi đã tháo (null)', () => {
    const items = { [petShardItem(B)]: D.unlockShards };
    expect(mustOk(save({ pets: owning(), items }), { kind: 'pet_unlock', petId: B }, ctx).state.pets!.active).toBe(A);
    expect(mustOk(save({ pets: owning(1, 1, { active: null }), items }), { kind: 'pet_unlock', petId: B }, ctx).state.pets!.active).toBeNull();
  });

  it('từ chối: thiếu mảnh, đã có', () => {
    expect(mustFail(save({ items: { [petShardItem(B)]: D.unlockShards - 1 } }), { kind: 'pet_unlock', petId: B }, ctx)).toMatch(/Không đủ/);
    expect(mustFail(save({ pets: owning(), items: { [petShardItem(A)]: 999 } }), { kind: 'pet_unlock', petId: A }, ctx)).toMatch(/Đã có/);
  });
});

describe('pet_level_up', () => {
  it('lên 1 cấp mặc định, trừ đúng giá', () => {
    const cost = mergeReward(petLevelCost(2));
    const r = mustOk(save({ pets: owning(), items: toItems(cost) }), { kind: 'pet_level_up', petId: A }, ctx);
    expect(r.state.pets!.owned[A]!.level).toBe(2);
    expect(mergeReward(r.result.cost)).toEqual(cost);
    expect(r.result.meta).toEqual({ level: 2, from: 1, levels: 1 });
    for (const c of cost) expect(r.state.items[c.item]).toBe(0);
  });

  it('dừng khi thiếu vật liệu', () => {
    const cost = costRange(1, 4);
    const r = mustOk(save({ pets: owning(), items: toItems(cost) }), { kind: 'pet_level_up', petId: A, levels: 10 }, ctx);
    expect(r.state.pets!.owned[A]!.level).toBe(4);
    expect(r.result.meta).toMatchObject({ levels: 3 });
    expectNoNegative(r.state);
  });

  it('dừng ở cấp tối đa theo sao, hết cấp thì từ chối', () => {
    const cap = petLevelCap(1);
    const s = save({ pets: owning(cap - 2), items: { [FOOD]: 1e7, vang: 1e9 } });
    const r = mustOk(s, { kind: 'pet_level_up', petId: A, levels: 50 }, ctx);
    expect(r.state.pets!.owned[A]!.level).toBe(cap);
    expect(mustFail(r.state, { kind: 'pet_level_up', petId: A }, ctx)).toMatch(/hết cấp/);
    expect(mustFail(save({ pets: owning(petLevelCap(D.maxStar), D.maxStar), items: { [FOOD]: 1e7, vang: 1e9 } }), { kind: 'pet_level_up', petId: A }, ctx)).toMatch(/tối đa/);
  });

  it('từ chối: thiếu vật liệu cấp đầu, chưa sở hữu, số cấp sai', () => {
    expect(mustFail(save({ pets: owning() }), { kind: 'pet_level_up', petId: A }, ctx)).toMatch(/Không đủ/);
    expect(mustFail(save({ pets: owning(), items: { [FOOD]: 1e7, vang: 1e9 } }), { kind: 'pet_level_up', petId: B }, ctx)).toMatch(/Chưa có/);
    for (const levels of [0, -1, 1.5]) expect(mustFail(save({ pets: owning() }), { kind: 'pet_level_up', petId: A, levels }, ctx)).toMatch(/số nguyên/);
  });
});

describe('pet_star_up', () => {
  it('trừ petStarCost, sao + 1, cấp giữ nguyên', () => {
    const need = petStarCost(1);
    const r = mustOk(save({ pets: owning(7), items: { [petShardItem(A)]: need } }), { kind: 'pet_star_up', petId: A }, ctx);
    expect(r.state.pets!.owned[A]).toEqual({ level: 7, star: 2 });
    expect(r.state.items[petShardItem(A)]).toBe(0);
    expect(r.result.meta).toEqual({ star: 2 });
  });

  it('từ chối: thiếu mảnh, tối đa sao, chưa sở hữu', () => {
    expect(mustFail(save({ pets: owning(), items: { [petShardItem(A)]: petStarCost(1) - 1 } }), { kind: 'pet_star_up', petId: A }, ctx)).toMatch(/Không đủ/);
    expect(mustFail(save({ pets: owning(1, D.maxStar), items: { [petShardItem(A)]: 9999 } }), { kind: 'pet_star_up', petId: A }, ctx)).toMatch(/tối đa sao/);
    expect(mustFail(save({ pets: owning(), items: { [petShardItem(B)]: 9999 } }), { kind: 'pet_star_up', petId: B }, ctx)).toMatch(/Chưa có/);
  });
});

describe('pet_equip', () => {
  const two = (): PetsState => ({ owned: { [A]: { level: 1, star: 1 }, [B]: { level: 3, star: 1 } }, active: A, starter: true, nestAt: NOW });
  it('đổi con, tháo con, từ chối khi chưa sở hữu hay đang mang', () => {
    const r = mustOk(save({ pets: two() }), { kind: 'pet_equip', petId: B }, ctx);
    expect(r.state.pets!.active).toBe(B);
    const off = mustOk(r.state, { kind: 'pet_equip', petId: null }, ctx);
    expect(off.state.pets!.active).toBeNull();
    expect(mustFail(off.state, { kind: 'pet_equip', petId: null }, ctx)).toMatch(/không mang/);
    expect(mustFail(save({ pets: owning() }), { kind: 'pet_equip', petId: B }, ctx)).toMatch(/Chưa có/);
    expect(mustFail(save({ pets: two() }), { kind: 'pet_equip', petId: A }, ctx)).toMatch(/Đang mang/);
  });

  it('con đang mang vào trận và cộng lực chiến đội', () => {
    const none = save();
    const s = save({ pets: owning(10, 2) });
    expect(teamPetPower(none, C)).toBe(0);
    expect(teamPetPower(s, C)).toBe(petPower(A, 10, 2));
    expect(arenaPower(s, C)).toBe(arenaPower(none, C) + petPower(A, 10, 2));
    expect(arenaPower(save({ pets: owning(10, 2, { active: null }) }), C)).toBe(arenaPower(none, C));
    const started = mustOk(s, { kind: 'start_battle', spec: { mode: 'campaign', stage: s.campaign.cleared + 1 } }, ctx);
    const input = battleInputFor(started.state, started.state.battle.session!, C);
    expect(input.left.pet).toEqual({ petId: A, level: 10, star: 2 });
  });
});

describe('pet_hatch', () => {
  const shardsOf = (r: Reward) => r.reduce((s, x) => s + x.qty, 0);

  it('lượt miễn phí của ngày trước, rồi trứng, rồi Kim Cương; cost đúng', () => {
    const s = save({ items: { [EGG]: 3, [GEM]: 1e5 } });
    const r = mustOk(s, { kind: 'pet_hatch', count: 10 }, ctx);
    const free = D.hatch.freePerDay;
    const gemEggs = 10 - free - 3;
    expect(r.result.meta).toMatchObject({ free, eggs: 3, gems: gemEggs * D.hatch.diamondPrice });
    expect(mergeReward(r.result.cost)).toEqual(mergeReward([{ item: EGG, qty: 3 }, { item: GEM, qty: gemEggs * D.hatch.diamondPrice }]));
    expect(r.state.items[EGG]).toBe(0);
    expect(r.state.items[GEM]).toBe(1e5 - gemEggs * D.hatch.diamondPrice);
    expect(shardsOf(r.result.reward)).toBeGreaterThanOrEqual(10 * D.hatch.shardsMin);
    expect(shardsOf(r.result.reward)).toBeLessThanOrEqual(10 * D.hatch.shardsMax);
    expect(String(r.result.meta!.rolls).split(',')).toHaveLength(10);
    for (const x of r.result.reward) expect(r.state.items[x.item]).toBe(x.qty);
    expect(r.result.events?.find(e => e.type === 'gem_spent')?.n).toBe(gemEggs * D.hatch.diamondPrice);
    expectNoNegative(r.state);
  });

  it('lượt miễn phí dùng hết trong ngày, ngày game mới thì về lại', () => {
    const r1 = mustOk(save(), { kind: 'pet_hatch', count: 1 }, ctx);
    expect(r1.result.cost).toEqual([]);
    expect(petHatchInfo(r1.state, NOW, C).freeLeft).toBe(D.hatch.freePerDay - 1);
    let s = r1.state;
    for (let i = 1; i < D.hatch.freePerDay; i++) s = mustOk(s, { kind: 'pet_hatch', count: 1 }, ctx).state;
    expect(mustFail(s, { kind: 'pet_hatch', count: 1 }, ctx)).toMatch(/Không đủ/);
    const tomorrow = makeCtx(NOW + 24 * HOUR, 7, false);
    expect(petHatchInfo(s, NOW + 24 * HOUR, C).freeLeft).toBe(D.hatch.freePerDay);
    const r2 = mustOk(s, { kind: 'pet_hatch', count: 1 }, tomorrow);
    expect(r2.result.cost).toEqual([]);
  });

  it('thiếu Kim Cương thì từ chối cả lệnh, không trừ gì', () => {
    const s = save({ items: { [EGG]: 2, [GEM]: 1 } });
    expect(mustFail(s, { kind: 'pet_hatch', count: 10 }, ctx)).toMatch(/Không đủ/);
  });

  it('tất định theo seed, seed khác ra khác', () => {
    const s = save({ items: { [GEM]: 1e6 } });
    const a = mustOk(s, { kind: 'pet_hatch', count: 10 }, makeCtx(NOW, 11, false));
    const b = mustOk(s, { kind: 'pet_hatch', count: 10 }, makeCtx(NOW, 11, false));
    expect(b.result.meta!.rolls).toBe(a.result.meta!.rolls);
    expect(b.state).toEqual(a.state);
    const others = [12, 13, 14].map(seed => mustOk(s, { kind: 'pet_hatch', count: 10 }, makeCtx(NOW, seed, false)).result.meta!.rolls);
    expect(others.some(x => x !== a.result.meta!.rolls)).toBe(true);
  });

  it('ra đủ mọi con trong bảng sau nhiều lượt', () => {
    let s = save({ items: { [GEM]: 1e8 } });
    const seen = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const r = mustOk(s, { kind: 'pet_hatch', count: 10 }, makeCtx(NOW, 100 + i, false));
      s = r.state;
      for (const x of r.result.reward) seen.add(x.item);
    }
    for (const t of petHatchTable()) expect(seen.has(petShardItem(t.petId))).toBe(true);
  });

  it('ấp 10 thêm tenBonusActive mảnh cho con đang mang, ấp 1 thì không', () => {
    const bonus = D.hatch.tenBonusActive ?? 0;
    expect(bonus).toBeGreaterThan(0);
    const s = save({ pets: owning(), items: { [GEM]: 1e6 } });
    const r = mustOk(s, { kind: 'pet_hatch', count: 10 }, ctx);
    expect(r.result.meta).toMatchObject({ bonusPet: A, bonus });
    const rolled = String(r.result.meta!.rolls).split(',').reduce((n, x) => n + Number(x.split(':')[1]), 0);
    expect(shardsOf(r.result.reward)).toBe(rolled + bonus);
    const rolledA = String(r.result.meta!.rolls).split(',').filter(x => x.startsWith(`${A}:`)).reduce((n, x) => n + Number(x.split(':')[1]), 0);
    expect(r.state.items[petShardItem(A)]).toBe(rolledA + bonus);
    expect(mustOk(s, { kind: 'pet_hatch', count: 1 }, ctx).result.meta).toMatchObject({ bonusPet: '', bonus: 0 });
    expect(petHatchInfo(s, NOW, C)).toMatchObject({ tenBonus: bonus, tenBonusPet: A });
  });

  it('chưa mang thì thưởng cho con ra nhiều mảnh nhất, hòa theo order', () => {
    const bonus = D.hatch.tenBonusActive ?? 0;
    for (let seed = 1; seed <= 20; seed++) {
      const r = mustOk(save({ items: { [GEM]: 1e6 } }), { kind: 'pet_hatch', count: 10 }, makeCtx(NOW, seed, false));
      const got = new Map<string, number>();
      for (const x of String(r.result.meta!.rolls).split(',')) {
        const [id, q] = x.split(':');
        got.set(id!, (got.get(id!) ?? 0) + Number(q));
      }
      const top = Math.max(...got.values());
      const want = D.order.find(id => (got.get(id) ?? 0) === top)!;
      expect(r.result.meta).toMatchObject({ bonusPet: want, bonus });
    }
    expect(petHatchInfo(save(), NOW, C).tenBonusPet).toBe('');
  });

  it('count sai bị từ chối', () => {
    expect(mustFail(save({ items: { [GEM]: 1e6 } }), { kind: 'pet_hatch', count: 3 as 1 }, ctx)).toMatch(/1 hoặc 10/);
  });
});

describe('pet_collect và ổ', () => {
  it('sinh theo giờ, cập nhật nestAt giữ phần lẻ', () => {
    const s = save({ pets: owning() });
    const later = NOW + 2 * HOUR + 30 * 60000;
    const r = mustOk(s, { kind: 'pet_collect' }, makeCtx(later, 1, false));
    const food = petNestFood(150);
    expect(r.result.reward).toEqual([{ item: FOOD, qty: food }]);
    expect(r.state.items[FOOD]).toBe(food);
    expect(r.state.pets!.nestAt).toBeLessThanOrEqual(later);
    expect(r.state.pets!.nestAt).toBeGreaterThan(NOW);
    expect(r.result.meta).toEqual({ food, full: false });
  });

  it('có trần capHours giờ, đầy thì nestAt về now', () => {
    const s = save({ pets: owning() });
    const later = NOW + (D.nest.capHours + 30) * HOUR;
    const r = mustOk(s, { kind: 'pet_collect' }, makeCtx(later, 1, false));
    expect(r.result.reward[0]!.qty).toBe(petNestFood(D.nest.capHours * 60));
    expect(r.state.pets!.nestAt).toBe(later);
    expect(petNestInfo(s, later)).toMatchObject({ full: true, msToFull: 0, ready: petNestInfo(s, later).cap });
  });

  it('0 Linh Thực thì từ chối; ổ chưa chạy thì từ chối', () => {
    expect(mustFail(save({ pets: owning() }), { kind: 'pet_collect' }, ctx)).toMatch(/chưa có Linh Thực/);
    expect(mustFail(save(), { kind: 'pet_collect' }, ctx)).toMatch(/ổ chưa chạy/);
    expect(petNestInfo(save(), NOW).started).toBe(false);
  });

  it('nhận nhiều lần liên tiếp không nhiều hơn nhận một lần', () => {
    const s = save({ pets: owning() });
    let cur = s;
    let total = 0;
    for (let m = 7; m <= 300; m += 7) {
      const r = (() => { try { return mustOk(cur, { kind: 'pet_collect' }, makeCtx(NOW + m * 60000, 1, false)); } catch { return null; } })();
      if (r) { cur = r.state; total += r.result.reward[0]!.qty; }
    }
    expect(total).toBeLessThanOrEqual(petNestFood(294));
    expect(total).toBeGreaterThanOrEqual(petNestFood(294) - 1);
  });
});

describe('petView, petList, petHatchInfo', () => {
  it('chưa sở hữu: mảnh cần là unlockShards, xem trước cấp 1 sao 1', () => {
    const v = petView(save({ items: { [petShardItem(B)]: D.unlockShards } }), B, C)!;
    expect(v).toMatchObject({ owned: false, active: false, level: 1, star: 1, shardsNeed: D.unlockShards, canUnlock: true, canStarUp: false, nextCost: null });
    expect(v.power).toBe(petPower(B, 1, 1));
    expect(petView(save(), 'khong_co', C)).toBeNull();
  });

  it('đã sở hữu: trần, giá cấp kế, lên sao, chiêu, hào quang', () => {
    const s = save({ pets: owning(5, 1), items: { ...toItems(costRange(5, 8)), [petShardItem(A)]: petStarCost(1) } });
    const v = petView(s, A, C)!;
    expect(v).toMatchObject({ owned: true, active: true, level: 5, cap: petLevelCap(1), star: 1, canLevel: true, maxLevels: 3, canStarUp: true, shardsNeed: petStarCost(1) });
    expect(v.nextCost).toEqual(mergeReward(petLevelCost(6)));
    expect(v.atk).toBeGreaterThan(0);
    expect(v.skill.id).toBe(C.sim.pets![A]!.skill.id);
    expect(v.auraTiers).toEqual([]);
    expect(v.nextAura?.star).toBe(C.sim.pets![A]!.aura?.[0]?.star);
    const top = petView(save({ pets: owning(1, D.maxStar) }), A, C)!;
    expect(top.nextSkill).toBeNull();
    expect(top.nextAura).toBeNull();
    expect(top.shardsNeed).toBe(0);
    expect(top.aura.length).toBe((C.sim.pets![A]!.aura ?? []).reduce((n, a) => n + a.bonus.length, 0));
  });

  it('petList theo thứ tự order', () => {
    expect(petList(save(), C).map(v => v.petId)).toEqual(D.order.filter(id => C.sim.pets?.[id]));
  });

  it('petHatchInfo: giá 1 và 10 quả', () => {
    const info = petHatchInfo(save({ items: { [EGG]: 4, [GEM]: 0 } }), NOW, C);
    expect(info).toMatchObject({ featureOpen: true, freeLeft: D.hatch.freePerDay, eggs: 4 });
    expect(info.one).toMatchObject({ free: Math.min(1, D.hatch.freePerDay), gems: 0, canPay: true });
    expect(info.ten.gemEggs).toBe(10 - D.hatch.freePerDay - 4);
    expect(info.ten.canPay).toBe(info.ten.gems === 0);
  });
});
