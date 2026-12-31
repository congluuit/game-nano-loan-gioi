import { describe, expect, it } from 'vitest';
import { EQUIP_RARITIES, EQUIP_SLOTS, equipment as data, equipSlotIndex, heroOrder, mergeReward } from '@nxt/data';
import type { EquipRarity, EquipSlot, Reward } from '@nxt/data';
import { Rng } from '@nxt/sim';
import {
  addEquips, bagCount, blueprintItem, dismantleValue, DUST_ITEM, ENHANCE_STONE_ITEM, enhanceCost, expandCost, forgeCost,
  gearScore, makeCtx, mergeCost, rollEquip, slotOf, transferCost
} from '../src';
import type { Command, EquipState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, run, setup, withItems } from './helpers';

const H1 = 'lu_bo';
const H2 = 'luu_bi';
/** Tướng có trong game mà save mới chưa sở hữu. */
const NOT_OWNED = heroOrder.find(id => !['gia_cat_luong', 'tao_thao', 'lu_bo', 'luu_bi', 'chu_du', 'duong_tang',
  'tru_bat_gioi', 'ton_ngo_khong', 'vo_tong', 'nguy_quan_tu', 'chu_cuoi', 'thanh_giong'].includes(id))!;
const RICH = { vang: 1e12, da_cuonghoa: 1e7, kimcuong: 1e6, ...Object.fromEntries(data.tiers.map(t => [blueprintItem(t.tier), 1e4])) };

const EVENT_SET = data.sets.find(x => x.event)!.id;
const qty = (s: PlayerState, item: string) => s.items[item] ?? 0;
const sumOf = (r: Reward, item: string) => r.filter(x => x.item === item).reduce((a, x) => a + x.qty, 0);

/** Ctx riêng để dựng món cho test (không đụng rng của ctx đang thử). */
const B = makeCtx(NOW, 7, true);
function item(slot: EquipSlot, o: { tier?: number; rarity?: EquipRarity; set?: string; plus?: number } = {}): EquipState {
  const eq = rollEquip({ tier: o.tier ?? 1, source: 'dev', rarity: o.rarity ?? 'rare', set: o.set ?? 'vanphong', slot }, B);
  return { ...eq, plus: o.plus ?? 0 };
}
/** Thêm món thẳng vào kho (không qua lệnh), trả state và id theo thứ tự. */
function put(state: PlayerState, ...eqs: EquipState[]) {
  const r = addEquips(state, eqs);
  expect(r.overflow).toHaveLength(0);
  return { state: r.state, ids: r.ids };
}

/** Bất biến của kho: owner và HeroState.equip trỏ về nhau, đúng ô; số món không vượt cap; id `e<n>` với n không quá seq. */
function expectInvariant(s: PlayerState) {
  expect(bagCount(s)).toBeLessThanOrEqual(s.equipBag.cap);
  for (const [id, eq] of Object.entries(s.equipment)) {
    const m = /^e(\d+)$/.exec(id);
    expect(m, `id ${id}`).not.toBeNull();
    expect(Number(m![1])).toBeLessThanOrEqual(s.equipBag.seq);
    expect(eq.plus).toBeGreaterThanOrEqual(0);
    expect(eq.plus).toBeLessThanOrEqual(data.enhance.maxPlus);
    if (eq.owner !== null) expect(s.heroes[eq.owner]?.equip[equipSlotIndex(slotOf(eq, data))], `owner của ${id}`).toBe(id);
  }
  for (const [heroId, hero] of Object.entries(s.heroes)) {
    expect(hero.equip).toHaveLength(5);
    hero.equip.forEach((id, i) => {
      if (id === null) return;
      const eq = s.equipment[id];
      expect(eq?.owner, `${heroId} ô ${i}`).toBe(heroId);
      expect(equipSlotIndex(slotOf(eq!, data))).toBe(i);
    });
  }
  expectNoNegative(s);
}

describe('equip, unequip', () => {
  it('mặc vào đúng ô, hai phía khớp; món cũ trong ô về kho', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a, b, c] } = put(state, item('weapon'), item('weapon', { tier: 2 }), item('boots'));
    const s1 = mustOk(s0, { kind: 'equip', heroId: H1, equipId: a! }, ctx);
    expect(s1.state.heroes[H1]!.equip[0]).toBe(a);
    expect(s1.state.equipment[a!]!.owner).toBe(H1);
    expect(s1.state.items).toBe(s0.items);
    const s2 = mustOk(s1.state, { kind: 'equip', heroId: H1, equipId: b! }, ctx);
    expect(s2.result.meta).toMatchObject({ slot: 'weapon', replaced: a });
    expect(s2.state.heroes[H1]!.equip[0]).toBe(b);
    expect(s2.state.equipment[a!]!.owner).toBeNull();
    const s3 = mustOk(s2.state, { kind: 'equip', heroId: H1, equipId: c! }, ctx);
    expect(s3.state.heroes[H1]!.equip).toEqual([b, null, null, c, null]);
    expectInvariant(s3.state);
  });

  it('món đang ở tướng khác thì chuyển sang', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a] } = put(state, item('armor'));
    const s1 = mustOk(s0, { kind: 'equip', heroId: H1, equipId: a! }, ctx).state;
    const r = mustOk(s1, { kind: 'equip', heroId: H2, equipId: a! }, ctx);
    expect(r.result.meta).toMatchObject({ from: H1 });
    expect(r.state.heroes[H1]!.equip[1]).toBeNull();
    expect(r.state.heroes[H2]!.equip[1]).toBe(a);
    expect(r.state.equipment[a!]!.owner).toBe(H2);
    expectInvariant(r.state);
  });

  it('tướng chưa sở hữu, món không có, đang mặc rồi đều bị từ chối', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a] } = put(state, item('helmet'));
    expect(mustFail(s0, { kind: 'equip', heroId: NOT_OWNED, equipId: a! }, ctx)).toContain('Chưa sở hữu');
    expect(mustFail(s0, { kind: 'equip', heroId: 'constructor', equipId: a! }, ctx)).toContain('Chưa sở hữu');
    expect(mustFail(s0, { kind: 'equip', heroId: H1, equipId: 'e999' }, ctx)).toContain('Không có món');
    expect(mustFail(s0, { kind: 'equip', heroId: H1, equipId: 'toString' }, ctx)).toContain('Không có món');
    const s1 = mustOk(s0, { kind: 'equip', heroId: H1, equipId: a! }, ctx).state;
    expect(mustFail(s1, { kind: 'equip', heroId: H1, equipId: a! }, ctx)).toContain('đang mặc');
  });

  it('unequip đưa món về kho; món ở kho hay không có thì từ chối', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a] } = put(state, item('boots'));
    expect(mustFail(s0, { kind: 'unequip', equipId: a! }, ctx)).toContain('đang ở kho');
    expect(mustFail(s0, { kind: 'unequip', equipId: 'e5' }, ctx)).toContain('Không có món');
    const s1 = mustOk(s0, { kind: 'equip', heroId: H1, equipId: a! }, ctx).state;
    const r = mustOk(s1, { kind: 'unequip', equipId: a! }, ctx);
    expect(r.state.equipment[a!]!.owner).toBeNull();
    expect(r.state.heroes[H1]!.equip[3]).toBeNull();
    expect(r.result.meta).toEqual({ heroId: H1 });
    expectInvariant(r.state);
  });
});

describe('equip_best, unequip_all', () => {
  it('mỗi ô chọn món gearScore cao nhất trong kho và đồ đang mặc, không lấy của tướng khác', () => {
    const { state, ctx } = setup();
    const { state: s0, ids } = put(state,
      item('weapon', { tier: 1, rarity: 'common' }), item('weapon', { tier: 3 }), item('weapon', { tier: 5 }),
      item('armor', { tier: 2 }), item('helmet', { tier: 1 }), item('helmet', { tier: 4, plus: 5 }));
    const [w1, w3, w5, ar, h1, h4] = ids as [string, string, string, string, string, string];
    // H2 giữ vũ khí bậc 5: H1 không được lấy.
    const s1 = mustOk(mustOk(s0, { kind: 'equip', heroId: H2, equipId: w5 }, ctx).state, { kind: 'equip', heroId: H1, equipId: h1 }, ctx).state;
    expect(gearScore(s1.equipment[h4]!, data)).toBeGreaterThan(gearScore(s1.equipment[h1]!, data));
    const r = mustOk(s1, { kind: 'equip_best', heroId: H1 }, ctx);
    expect(r.state.heroes[H1]!.equip).toEqual([w3, ar, h4, null, null]);
    expect(r.result.meta).toEqual({ changed: 3 });
    expect(r.state.equipment[w5]!.owner).toBe(H2);
    expect(r.state.equipment[h1]!.owner).toBeNull();
    expect(r.state.equipment[w1]!.owner).toBeNull();
    expectInvariant(r.state);
    expect(mustFail(r.state, { kind: 'equip_best', heroId: H1 }, ctx)).toContain('tốt nhất');
  });

  it('kho rỗng và chưa mặc gì thì từ chối; tướng chưa sở hữu từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, { kind: 'equip_best', heroId: H1 }, ctx)).toContain('tốt nhất');
    expect(mustFail(state, { kind: 'equip_best', heroId: NOT_OWNED }, ctx)).toContain('Chưa sở hữu');
  });

  it('unequip_all tháo hết về kho; không mặc gì thì từ chối', () => {
    const { state, ctx } = setup();
    const { state: s0 } = put(state, item('weapon'), item('armor'), item('boots'));
    expect(mustFail(s0, { kind: 'unequip_all', heroId: H1 }, ctx)).toContain('không mặc');
    const s1 = mustOk(s0, { kind: 'equip_best', heroId: H1 }, ctx).state;
    const r = mustOk(s1, { kind: 'unequip_all', heroId: H1 }, ctx);
    expect(r.result.meta).toEqual({ count: 3 });
    expect(r.state.heroes[H1]!.equip).toEqual([null, null, null, null, null]);
    expect(Object.values(r.state.equipment).every(e => e.owner === null)).toBe(true);
    expectInvariant(r.state);
    expect(mustFail(state, { kind: 'unequip_all', heroId: NOT_OWNED }, ctx)).toContain('Chưa sở hữu');
  });
});

describe('enhance', () => {
  it('một cấp: trừ đúng enhanceCost, plus tăng 1', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a] } = put(withItems(state, { vang: 10_000, da_cuonghoa: 10 }), item('weapon', { tier: 3 }));
    const cost = enhanceCost(s0.equipment[a!]!, data)!;
    const r = mustOk(s0, { kind: 'enhance', equipId: a! }, ctx);
    expect(r.result.cost).toEqual(cost);
    expect(r.result.meta).toEqual({ levels: 1, plus: 1 });
    expect(r.state.equipment[a!]!.plus).toBe(1);
    expect(qty(r.state, 'vang')).toBe(10_000 - sumOf(cost, 'vang'));
    expect(qty(r.state, ENHANCE_STONE_ITEM)).toBe(10 - sumOf(cost, ENHANCE_STONE_ITEM));
    expect(r.state.heroes).toBe(s0.heroes);
  });

  it('times liên tiếp dừng khi thiếu tài nguyên, không âm; món đang mặc vẫn cường hóa được', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a] } = put(state, item('weapon'));
    const s1 = mustOk(s0, { kind: 'equip', heroId: H1, equipId: a! }, ctx).state;
    // Đủ cho đúng 3 cấp đầu.
    let need: Reward = [];
    for (let p = 0; p < 3; p++) need = mergeReward([...need, ...enhanceCost({ tier: 1, plus: p }, data)!]);
    const s2 = withItems(s1, { vang: sumOf(need, 'vang'), da_cuonghoa: sumOf(need, ENHANCE_STONE_ITEM) });
    const r = mustOk(s2, { kind: 'enhance', equipId: a!, times: 10 }, ctx);
    expect(r.result.meta).toEqual({ levels: 3, plus: 3 });
    expect(r.result.cost).toEqual(need);
    expect(qty(r.state, 'vang')).toBe(0);
    expect(qty(r.state, ENHANCE_STONE_ITEM)).toBe(0);
    expect(r.state.equipment[a!]!.owner).toBe(H1);
    expectInvariant(r.state);
    expect(mustFail(r.state, { kind: 'enhance', equipId: a! }, ctx)).toContain('Không đủ');
  });

  it('thiếu ngay cấp đầu, tới maxPlus, times sai, món không có đều bị từ chối', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a, b] } = put(withItems(state, { vang: 0, da_cuonghoa: 0 }), item('armor'), item('armor', { plus: data.enhance.maxPlus }));
    expect(mustFail(s0, { kind: 'enhance', equipId: a! }, ctx)).toMatch(/Không đủ Vàng \(cần \d+, có 0\); Đá Cường Hóa/);
    const rich = withItems(s0, RICH);
    expect(mustFail(rich, { kind: 'enhance', equipId: b! }, ctx)).toContain(`tối đa +${data.enhance.maxPlus}`);
    for (const times of [0, -1, 1.5, Number.NaN]) expect(mustFail(rich, { kind: 'enhance', equipId: a!, times }, ctx)).toContain('nguyên dương');
    expect(mustFail(rich, { kind: 'enhance', equipId: 'e77' }, ctx)).toContain('Không có món');
  });
});

describe('transfer_plus', () => {
  it('đổi plus giữa hai món cùng ô, tốn vàng theo transferCost', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a, b] } = put(withItems(state, { vang: 1e6 }), item('helmet', { plus: 7 }), item('helmet', { tier: 3, plus: 2 }));
    const cost = transferCost({ plus: 7 }, { tier: 3 }, data);
    const r = mustOk(s0, { kind: 'transfer_plus', from: a!, to: b! }, ctx);
    expect(r.result.cost).toEqual(cost);
    expect(r.state.equipment[a!]!.plus).toBe(2);
    expect(r.state.equipment[b!]!.plus).toBe(7);
    expect(qty(r.state, 'vang')).toBe(1e6 - sumOf(cost, 'vang'));
  });

  it('khác ô, from chưa cường hóa, trùng món, thiếu vàng đều bị từ chối', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a, b, c] } = put(withItems(state, { vang: 0 }), item('helmet', { plus: 3 }), item('boots'), item('helmet'));
    expect(mustFail(s0, { kind: 'transfer_plus', from: a!, to: b! }, ctx)).toContain('cùng ô');
    expect(mustFail(s0, { kind: 'transfer_plus', from: c!, to: a! }, ctx)).toContain('chưa cường hóa');
    expect(mustFail(s0, { kind: 'transfer_plus', from: a!, to: a! }, ctx)).toContain('hai món khác nhau');
    expect(mustFail(s0, { kind: 'transfer_plus', from: a!, to: 'e99' }, ctx)).toContain('Không có món');
    expect(mustFail(s0, { kind: 'transfer_plus', from: a!, to: c! }, ctx)).toContain('Không đủ Vàng');
  });
});

describe('merge', () => {
  it('3 món cùng bậc cùng phẩm ra 1 món bậc trên, phẩm giữ, bộ và ô theo một món gốc, plus cao nhất', () => {
    const { state, ctx } = setup();
    const { state: s0, ids } = put(withItems(state, { vang: 1e6 }),
      item('weapon', { tier: 2, rarity: 'epic', set: 'vanphong', plus: 3 }),
      item('armor', { tier: 2, rarity: 'epic', set: 'phongbat', plus: 9 }),
      item('boots', { tier: 2, rarity: 'epic', set: 'vanphong' }));
    const r = mustOk(s0, { kind: 'merge', equipIds: ids }, ctx);
    expect(r.result.cost).toEqual(mergeCost(2, data));
    expect(r.result.equips).toHaveLength(1);
    const id = r.result.equips![0]!;
    expect(id).toBe(`e${s0.equipBag.seq + 1}`);
    const eq = r.state.equipment[id]!;
    expect(eq.tier).toBe(3);
    expect(eq.rarity).toBe('epic');
    expect(eq.plus).toBe(9);
    expect(eq.owner).toBeNull();
    expect(eq.subs).toHaveLength(data.rarities.find(x => x.id === 'epic')!.subs);
    const origins = ids.map(x => s0.equipment[x]!);
    expect(origins.some(o => o.set === eq.set && slotOf(o, data) === slotOf(eq, data))).toBe(true);
    for (const x of ids) expect(r.state.equipment[x]).toBeUndefined();
    expect(bagCount(r.state)).toBe(1);
    expect(qty(r.state, 'vang')).toBe(1e6 - mergeCost(2, data)![0]!.qty);
    expectInvariant(r.state);
  });

  it('sai số món, trùng, khác bậc, khác phẩm, đang mặc, bậc cao nhất, thiếu vàng đều bị từ chối', () => {
    const { state, ctx } = setup();
    const top = data.tiers.length;
    const { state: s0, ids } = put(withItems(state, { vang: 0 }),
      item('weapon'), item('armor'), item('boots'), item('helmet', { tier: 2 }), item('helmet', { rarity: 'epic' }),
      item('weapon', { tier: top }), item('armor', { tier: top }), item('boots', { tier: top }));
    const [a, b, c, t2, ep, x, y, z] = ids as string[];
    expect(mustFail(s0, { kind: 'merge', equipIds: [a!, b!] }, ctx)).toContain('đúng 3');
    expect(mustFail(s0, { kind: 'merge', equipIds: [a!, b!, c!, t2!] }, ctx)).toContain('đúng 3');
    expect(mustFail(s0, { kind: 'merge', equipIds: [a!, a!, b!] }, ctx)).toContain('trùng');
    expect(mustFail(s0, { kind: 'merge', equipIds: [a!, b!, t2!] }, ctx)).toContain('cùng bậc');
    expect(mustFail(s0, { kind: 'merge', equipIds: [a!, b!, ep!] }, ctx)).toContain('cùng phẩm');
    expect(mustFail(s0, { kind: 'merge', equipIds: [x!, y!, z!] }, ctx)).toContain('bậc cao nhất');
    expect(mustFail(s0, { kind: 'merge', equipIds: [a!, b!, 'e999'] }, ctx)).toContain('Không có món');
    expect(mustFail(s0, { kind: 'merge', equipIds: [a!, b!, c!] }, ctx)).toContain('Không đủ Vàng');
    const worn = mustOk(withItems(s0, RICH), { kind: 'equip', heroId: H1, equipId: a! }, ctx).state;
    expect(mustFail(worn, { kind: 'merge', equipIds: [a!, b!, c!] }, ctx)).toContain('tháo ra trước');
  });

  it('cùng state cùng seed thì cùng món', () => {
    const { state } = setup();
    const { state: s0, ids } = put(withItems(state, RICH), item('weapon'), item('armor'), item('boots'));
    const one = mustOk(s0, { kind: 'merge', equipIds: ids }, makeCtx(NOW, 99));
    const two = mustOk(s0, { kind: 'merge', equipIds: ids }, makeCtx(NOW, 99));
    expect(JSON.stringify(one.state)).toBe(JSON.stringify(two.state));
  });
});

describe('dismantle', () => {
  it('nhận tổng dismantleValue, các món biến mất', () => {
    const { state, ctx } = setup();
    const { state: s0, ids } = put(state, item('weapon', { tier: 4, rarity: 'legendary', plus: 10 }), item('boots', { rarity: 'common' }));
    const expected = mergeReward(ids.flatMap(id => dismantleValue(s0.equipment[id]!, data)));
    const r = mustOk(s0, { kind: 'dismantle', equipIds: ids }, ctx);
    expect(r.result.reward).toEqual(expected);
    expect(r.result.meta).toEqual({ count: 2 });
    expect(bagCount(r.state)).toBe(0);
    expect(qty(r.state, DUST_ITEM)).toBe(sumOf(expected, DUST_ITEM));
    expect(qty(r.state, ENHANCE_STONE_ITEM)).toBeGreaterThan(0);
    expect(qty(r.state, 'vang')).toBe(qty(s0, 'vang') + sumOf(expected, 'vang'));
    expect(r.state.equipBag.seq).toBe(s0.equipBag.seq);
  });

  it('rỗng, trùng, đang mặc, không có, sai kiểu đều bị từ chối', () => {
    const { state, ctx } = setup();
    const { state: s0, ids: [a, b] } = put(state, item('weapon'), item('armor'));
    expect(mustFail(s0, { kind: 'dismantle', equipIds: [] }, ctx)).toContain('ít nhất một');
    expect(mustFail(s0, { kind: 'dismantle', equipIds: [a!, a!] }, ctx)).toContain('trùng');
    expect(mustFail(s0, { kind: 'dismantle', equipIds: ['e9'] }, ctx)).toContain('Không có món');
    expect(mustFail(s0, { kind: 'dismantle', equipIds: 'e1' as unknown as string[] }, ctx)).toContain('không hợp lệ');
    const worn = mustOk(s0, { kind: 'equip', heroId: H1, equipId: b! }, ctx).state;
    expect(mustFail(worn, { kind: 'dismantle', equipIds: [a!, b!] }, ctx)).toContain('tháo ra trước');
  });
});

describe('forge', () => {
  it('tiêu Bản Vẽ và vàng, ra một món bậc tier, bộ không phải sự kiện', () => {
    const { state, ctx } = setup();
    const s0 = withItems(state, { vang: 1e6, [blueprintItem(3)]: 2 });
    const r = mustOk(s0, { kind: 'forge', tier: 3 }, ctx);
    expect(r.result.cost).toEqual(forgeCost(3, data));
    expect(r.result.equips).toEqual(['e1']);
    const eq = r.state.equipment['e1']!;
    expect(eq.tier).toBe(3);
    expect(eq.rarity).not.toBe('common');
    expect(data.sets.find(s => s.id === eq.set)!.event).toBeFalsy();
    expect(qty(r.state, blueprintItem(3))).toBe(2 - data.forge.blueprints);
    expect(r.state.equipBag.seq).toBe(1);
  });

  it('thiếu Bản Vẽ, bậc sai, kho đầy đều bị từ chối và không trừ gì', () => {
    const { state, ctx } = setup();
    expect(mustFail(withItems(state, { vang: 1e6 }), { kind: 'forge', tier: 1 }, ctx)).toContain('Bản Vẽ');
    for (const tier of [0, data.tiers.length + 1, 1.5]) expect(mustFail(withItems(state, RICH), { kind: 'forge', tier }, ctx)).toContain('không hợp lệ');
    const full = { ...withItems(state, RICH), equipBag: { seq: 0, cap: 2 } };
    const { state: s0 } = put(full, item('weapon'), item('armor'));
    expect(mustFail(s0, { kind: 'forge', tier: 1 }, ctx)).toContain('Kho trang bị đầy');
  });
});

describe('expand_bag', () => {
  it('thêm bag.step ô với bag.gem kim cương, tới bag.max thì từ chối', () => {
    const { state, ctx } = setup();
    let s = withItems(state, { kimcuong: 1e5 });
    const cost = expandCost(s, data)!;
    const r = mustOk(s, { kind: 'expand_bag' }, ctx);
    expect(r.result.cost).toEqual(cost);
    expect(r.state.equipBag.cap).toBe(data.bag.base + data.bag.step);
    expect(qty(r.state, 'kimcuong')).toBe(1e5 - data.bag.gem);
    s = r.state;
    while (s.equipBag.cap < data.bag.max) s = mustOk(s, { kind: 'expand_bag' }, ctx).state;
    expect(s.equipBag.cap).toBe(data.bag.max);
    expect(mustFail(s, { kind: 'expand_bag' }, ctx)).toContain('tối đa');
  });

  it('thiếu kim cương bị từ chối', () => {
    const { state, ctx } = setup();
    expect(mustFail(withItems(state, { kimcuong: data.bag.gem - 1 }), { kind: 'expand_bag' }, ctx)).toContain('Không đủ');
  });
});

describe('dev_grant_equip', () => {
  it('chỉ chạy khi ctx.dev', () => {
    const { state, ctx } = setup();
    expect(mustFail(state, { kind: 'dev_grant_equip', count: 1 }, ctx)).toContain('bản dev');
  });

  it('cấp đúng số món, cố định bậc, phẩm, bộ khi có ghi; dừng khi đầy kho', () => {
    const { state, ctx } = setup({ dev: true });
    const r = mustOk(state, { kind: 'dev_grant_equip', count: 5, tier: 4, rarity: 'legendary', set: EVENT_SET }, ctx);
    expect(r.result.equips).toEqual(['e1', 'e2', 'e3', 'e4', 'e5']);
    for (const id of r.result.equips!) {
      const eq = r.state.equipment[id]!;
      expect([eq.tier, eq.rarity, eq.set]).toEqual([4, 'legendary', EVENT_SET]);
    }
    const small = { ...state, equipBag: { seq: 0, cap: 3 } };
    const f = mustOk(small, { kind: 'dev_grant_equip', count: 10 }, ctx);
    expect(f.result.meta).toEqual({ count: 3, requested: 10 });
    expect(bagCount(f.state)).toBe(3);
    expect(mustFail(f.state, { kind: 'dev_grant_equip', count: 1 }, ctx)).toContain('đầy');
  });

  it('count, bậc, phẩm, bộ sai bị từ chối', () => {
    const { state, ctx } = setup({ dev: true });
    for (const count of [0, 201, 2.5, -3]) expect(mustFail(state, { kind: 'dev_grant_equip', count }, ctx)).toContain('1 đến 200');
    expect(mustFail(state, { kind: 'dev_grant_equip', count: 1, tier: 9 }, ctx)).toContain('Bậc');
    expect(mustFail(state, { kind: 'dev_grant_equip', count: 1, rarity: 'mythic' as EquipRarity }, ctx)).toContain('phẩm');
    expect(mustFail(state, { kind: 'dev_grant_equip', count: 1, set: 'khong_co' }, ctx)).toContain('bộ');
  });
});

describe('reset_hero, dev_remove_hero tháo trang bị', () => {
  it('reset_hero tháo mọi món về kho', () => {
    const { state, ctx } = setup();
    const { state: s0 } = put({ ...state, heroes: { ...state.heroes, [H1]: { ...state.heroes[H1]!, level: 10 } } }, item('weapon'), item('boots'));
    const s1 = mustOk(s0, { kind: 'equip_best', heroId: H1 }, ctx).state;
    const r = mustOk(s1, { kind: 'reset_hero', heroId: H1 }, ctx);
    expect(r.state.heroes[H1]!.level).toBe(1);
    expect(r.state.heroes[H1]!.equip).toEqual([null, null, null, null, null]);
    expect(Object.values(r.state.equipment).every(e => e.owner === null)).toBe(true);
    expectInvariant(r.state);
  });

  it('dev_remove_hero tháo món của tướng bị bỏ, tướng khác giữ nguyên', () => {
    const { state, ctx } = setup({ dev: true });
    const { state: s0, ids: [a, b] } = put(state, item('weapon'), item('weapon'));
    const s1 = mustOk(mustOk(s0, { kind: 'equip', heroId: H1, equipId: a! }, ctx).state, { kind: 'equip', heroId: H2, equipId: b! }, ctx).state;
    const r = mustOk(s1, { kind: 'dev_remove_hero', heroId: H1 }, ctx);
    expect(r.state.heroes[H1]).toBeUndefined();
    expect(r.state.equipment[a!]!.owner).toBeNull();
    expect(r.state.equipment[b!]!.owner).toBe(H2);
    expectInvariant(r.state);
  });
});

describe('bất biến qua chuỗi lệnh ngẫu nhiên', () => {
  it('500 lệnh: owner hai phía khớp, không vượt cap, id không dùng lại, không âm, state đầu vào không đổi', () => {
    const { state, ctx } = setup({ dev: true, seed: 2026 });
    const pick = new Rng(11);
    let s: PlayerState = { ...withItems(state, RICH), equipBag: { seq: 0, cap: 40 } };
    for (const h of [H1, H2]) s = { ...s, heroes: { ...s.heroes, [h]: { ...s.heroes[h]!, level: 30 } } };
    const heroIds = () => Object.keys(s.heroes);
    const anyEquip = () => pick.pick([...Object.keys(s.equipment), 'e0']);
    const bagIds = () => Object.keys(s.equipment).filter(id => s.equipment[id]!.owner === null);
    const seen = new Set<string>();
    let okCount = 0;
    for (let i = 0; i < 500; i++) {
      const h = pick.pick(heroIds());
      let cmd: Command;
      switch (pick.int(13)) {
        case 0: case 1: cmd = { kind: 'equip', heroId: h, equipId: anyEquip() }; break;
        case 2: cmd = { kind: 'unequip', equipId: anyEquip() }; break;
        case 3: cmd = { kind: 'equip_best', heroId: h }; break;
        case 4: cmd = { kind: 'unequip_all', heroId: h }; break;
        case 5: cmd = { kind: 'enhance', equipId: anyEquip(), times: 1 + pick.int(4) }; break;
        case 6: cmd = { kind: 'transfer_plus', from: anyEquip(), to: anyEquip() }; break;
        case 7: {
          // Ưu tiên bộ 3 món cùng bậc cùng phẩm trong kho để lệnh có cơ hội thành công.
          const groups = new Map<string, string[]>();
          for (const id of bagIds()) {
            const e = s.equipment[id]!;
            const k = `${e.tier}|${e.rarity}`;
            groups.set(k, [...(groups.get(k) ?? []), id]);
          }
          const g = [...groups.values()].find(x => x.length >= 3);
          cmd = { kind: 'merge', equipIds: g && pick.chance(0.8) ? g.slice(0, 3) : bagIds().slice(0, 3) };
          break;
        }
        case 8: cmd = { kind: 'dismantle', equipIds: [anyEquip(), ...(pick.chance(0.5) ? [anyEquip()] : [])] }; break;
        case 9: cmd = { kind: 'forge', tier: 1 + pick.int(3) }; break;
        case 10: cmd = pick.chance(0.3) ? { kind: 'expand_bag' } : { kind: 'reset_hero', heroId: h }; break;
        case 11: cmd = { kind: 'dev_grant_equip', count: 1 + pick.int(8), tier: 1 + pick.int(3), rarity: pick.pick(EQUIP_RARITIES) }; break;
        default: cmd = pick.chance(0.1) && heroIds().length > 3 ? { kind: 'dev_remove_hero', heroId: h } : { kind: 'equip_best', heroId: h };
      }
      const before = new Set(Object.keys(s.equipment));
      for (const id of before) seen.add(id);
      const r = run(s, cmd, ctx);
      if (!r.ok) continue;
      okCount++;
      for (const id of r.result.equips ?? []) {
        expect(seen.has(id), `id ${id} bị dùng lại`).toBe(false);
        seen.add(id);
      }
      s = r.state;
      expectInvariant(s);
    }
    expect(okCount).toBeGreaterThan(150);
  });
});

describe('kịch bản kiểm tra (DevPanel)', () => {
  it('cấp 50 món, mặc tốt nhất, cường hóa +15, hợp nhất, phân rã', () => {
    const { state, ctx } = setup({ dev: true, seed: 5 });
    let s = withItems(state, RICH);
    const g = mustOk(s, { kind: 'dev_grant_equip', count: 50 }, ctx);
    expect(g.result.equips).toHaveLength(50);
    s = g.state;

    const best = mustOk(s, { kind: 'equip_best', heroId: H1 }, ctx);
    expect(best.result.meta!['changed']).toBe(4);
    s = best.state;
    const weapon = s.heroes[H1]!.equip[0]!;
    const scoreBefore = gearScore(s.equipment[weapon]!, data);

    const en = mustOk(s, { kind: 'enhance', equipId: weapon, times: 99 }, ctx);
    expect(en.result.meta).toEqual({ levels: data.enhance.maxPlus, plus: data.enhance.maxPlus });
    s = en.state;
    expect(gearScore(s.equipment[weapon]!, data)).toBeGreaterThan(scoreBefore);

    // Hợp nhất: cấp thêm 3 món cùng bậc, phẩm rồi gộp.
    const trio = mustOk(s, { kind: 'dev_grant_equip', count: 3, tier: 2, rarity: 'rare' }, ctx);
    s = trio.state;
    const m = mustOk(s, { kind: 'merge', equipIds: trio.result.equips! }, ctx);
    s = m.state;
    expect(s.equipment[m.result.equips![0]!]!.tier).toBe(3);

    // Phân rã mọi món trong kho.
    const bag = Object.keys(s.equipment).filter(id => s.equipment[id]!.owner === null);
    const dustBefore = qty(s, DUST_ITEM);
    const d = mustOk(s, { kind: 'dismantle', equipIds: bag }, ctx);
    s = d.state;
    expect(bagCount(s)).toBe(4);
    expect(qty(s, DUST_ITEM)).toBeGreaterThan(dustBefore);
    expectInvariant(s);
  });
});

describe('tất định', () => {
  it('cùng state, cùng seed: forge và dev_grant_equip ra cùng kết quả', () => {
    const { state } = setup();
    const s0 = withItems(state, RICH);
    const cmds: Command[] = [{ kind: 'forge', tier: 2 }, { kind: 'dev_grant_equip', count: 20 }];
    for (const cmd of cmds) {
      const a = run(s0, cmd, makeCtx(NOW, 1234, true));
      const b = run(s0, cmd, makeCtx(NOW, 1234, true));
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });
});

it('EQUIP_SLOTS khớp chỉ số ô 0 đến 3', () => {
  expect(EQUIP_SLOTS.map(equipSlotIndex)).toEqual([0, 1, 2, 3]);
});
