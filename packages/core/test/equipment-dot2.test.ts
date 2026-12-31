// Khóa món (equip_lock), hợp nhất hàng loạt (merge_bulk), cường hóa cả bộ (enhance_hero), tự phân rã theo
// phẩm khi món rơi (equip_auto_dismantle, autoDismantle trong apply). Cờ khóa và cài đặt giữ qua migrate.
import { describe, expect, it } from 'vitest';
import { EQUIP_RARITIES, EQUIP_SLOTS, equipment as data } from '@nxt/data';
import type { EquipRarity, EquipSlot } from '@nxt/data';
import { addEquips, DUST_ITEM, makeCtx, migrate, rollEquip } from '../src';
import type { EquipState, PlayerState } from '../src';
import { expectNoNegative, mustFail, mustOk, NOW, setup, withItems } from './helpers';

const { state: fresh, ctx } = setup();
const B = makeCtx(NOW, 7, true);
const RICH = { vang: 1e12, da_cuonghoa: 1e7 };
function item(slot: EquipSlot, o: { tier?: number; rarity?: EquipRarity; plus?: number } = {}): EquipState {
  const eq = rollEquip({ tier: o.tier ?? 1, source: 'dev', rarity: o.rarity ?? 'rare', set: 'vanphong', slot }, B);
  return { ...eq, plus: o.plus ?? 0 };
}
function put(state: PlayerState, ...eqs: EquipState[]) {
  const r = addEquips(state, eqs);
  return { state: r.state, ids: r.ids };
}

describe('equip_lock', () => {
  it('khóa thì không phân rã, không hợp nhất; mở khóa thì được', () => {
    const { state, ids } = put(withItems(fresh, RICH), item('weapon'), item('weapon'), item('weapon'));
    const locked = mustOk(state, { kind: 'equip_lock', equipId: ids[0]!, locked: true }, ctx).state;
    expect(locked.equipment[ids[0]!]!.locked).toBe(true);
    expect(mustFail(locked, { kind: 'dismantle', equipIds: [ids[0]!] }, ctx)).toMatch(/đang khóa/);
    expect(mustFail(locked, { kind: 'merge', equipIds: ids }, ctx)).toMatch(/đang khóa/);
    const open = mustOk(locked, { kind: 'equip_lock', equipId: ids[0]!, locked: false }, ctx).state;
    expect(open.equipment[ids[0]!]!.locked).toBeUndefined();
    mustOk(open, { kind: 'dismantle', equipIds: [ids[0]!] }, ctx);
  });

  it('cờ khóa và cài đặt tự phân rã giữ qua migrate', () => {
    const { state, ids } = put(fresh, item('weapon'));
    const s = mustOk(state, { kind: 'equip_lock', equipId: ids[0]!, locked: true }, ctx).state;
    const s2 = mustOk(s, { kind: 'equip_auto_dismantle', rarities: ['common'] }, ctx).state;
    const back = migrate(JSON.parse(JSON.stringify(s2)), NOW);
    expect(back.equipment[ids[0]!]!.locked).toBe(true);
    expect(back.equipBag.auto).toEqual(['common']);
  });

  it('id lạ, cờ hỏng thì từ chối', () => {
    expect(mustFail(fresh, { kind: 'equip_lock', equipId: 'e999', locked: true }, ctx)).toMatch(/Không có/);
    const { state, ids } = put(fresh, item('weapon'));
    expect(mustFail(state, { kind: 'equip_lock', equipId: ids[0]!, locked: 'x' as unknown as boolean }, ctx)).toMatch(/không hợp lệ/);
  });
});

describe('merge_bulk', () => {
  it('gộp mọi bộ 3 cùng bậc, cùng phẩm, bỏ qua món khóa, gộp tiếp món vừa ra', () => {
    const nine = Array.from({ length: 9 }, () => item('weapon', { tier: 1, rarity: 'rare' }));
    const { state, ids } = put(withItems(fresh, RICH), ...nine, item('armor', { tier: 1, rarity: 'rare' }));
    const lockedOne = mustOk(state, { kind: 'equip_lock', equipId: ids[9]!, locked: true }, ctx).state;
    const r = mustOk(lockedOne, { kind: 'merge_bulk', maxTier: 2 }, ctx);
    // 9 món T1 thành 3 món T2, 3 món T2 thành 1 món T3; món khóa giữ nguyên.
    expect(r.result.meta).toMatchObject({ count: 4 });
    const left = Object.values(r.state.equipment);
    expect(left.filter(e => e.tier === 3)).toHaveLength(1);
    expect(left.filter(e => e.tier === 2)).toHaveLength(0);
    expect(r.state.equipment[ids[9]!]).toBeDefined();
    expect(r.result.equips).toHaveLength(1);
    expectNoNegative(r.state);
  });

  it('maxTier chặn bậc, rarities lọc phẩm, không có bộ nào thì từ chối', () => {
    const six = [...Array.from({ length: 3 }, () => item('weapon', { rarity: 'rare' })), ...Array.from({ length: 3 }, () => item('weapon', { rarity: 'epic' }))];
    const { state } = put(withItems(fresh, RICH), ...six);
    const r = mustOk(state, { kind: 'merge_bulk', maxTier: 1, rarities: ['epic'] }, ctx);
    expect(r.result.meta).toMatchObject({ count: 1 });
    expect(Object.values(r.state.equipment).filter(e => e.rarity === 'rare' && e.tier === 1)).toHaveLength(3);
    expect(mustFail(r.state, { kind: 'merge_bulk', maxTier: 1, rarities: ['epic'] }, ctx)).toMatch(/Không có bộ 3/);
    expect(mustFail(state, { kind: 'merge_bulk', maxTier: data.tiers.length }, ctx)).toMatch(/Bậc hợp nhất/);
  });
});

describe('enhance_hero', () => {
  const H = 'lu_bo';
  function worn(): PlayerState {
    let s = withItems(fresh, RICH);
    const eqs = EQUIP_SLOTS.map(slot => item(slot));
    const p = put(s, ...eqs);
    s = p.state;
    for (const id of p.ids) s = mustOk(s, { kind: 'equip', heroId: H, equipId: id }, ctx).state;
    return s;
  }

  it('mỗi món đang mặc lên times cấp', () => {
    const s = worn();
    const r = mustOk(s, { kind: 'enhance_hero', heroId: H, times: 3 }, ctx);
    const mine = Object.values(r.state.equipment).filter(e => e.owner === H);
    expect(mine).toHaveLength(EQUIP_SLOTS.length);
    for (const e of mine) expect(e.plus).toBe(3);
    expect(r.result.meta).toMatchObject({ levels: 3 * EQUIP_SLOTS.length });
    expectNoNegative(r.state);
  });

  it('thiếu tài nguyên thì lên đều từng cấp rồi dừng; không mặc gì thì từ chối', () => {
    const s = worn();
    const one = mustOk(s, { kind: 'enhance_hero', heroId: H, times: 1 }, ctx);
    const stones = s.items['da_cuonghoa']! - (one.state.items['da_cuonghoa'] ?? 0);
    const gold = s.items['vang']! - (one.state.items['vang'] ?? 0);
    // Đủ cho đúng một vòng rưỡi: món nào cũng lên ít nhất 1, chênh nhau không quá 1.
    const poor = { ...s, items: { ...s.items, da_cuonghoa: Math.floor(stones * 1.5), vang: gold * 10 } };
    const r = mustOk(poor, { kind: 'enhance_hero', heroId: H, times: 5 }, ctx);
    const plus = Object.values(r.state.equipment).filter(e => e.owner === H).map(e => e.plus);
    expect(Math.min(...plus)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...plus) - Math.min(...plus)).toBeLessThanOrEqual(1);
    expect(mustFail(fresh, { kind: 'enhance_hero', heroId: H }, ctx)).toMatch(/không mặc/);
  });
});

describe('tự phân rã', () => {
  it('lệnh rèn không bị áp dù bật mọi phẩm', () => {
    const s0 = mustOk(fresh, { kind: 'equip_auto_dismantle', rarities: [...EQUIP_RARITIES] }, ctx);
    expect(s0.state.equipBag.auto?.length).toBeGreaterThan(0);
    // Rèn: không tự phân rã.
    const forged = mustOk(withItems(s0.state, { vang: 1e9, ban_ve_t1: 10 }), { kind: 'forge', tier: 1 }, ctx);
    expect(forged.result.equips).toHaveLength(1);
  });

  it('dungeon_sweep có món rơi: món đúng phẩm đi thẳng ra bụi, thưởng có bụi, meta autoDismantled', () => {
    const def = ctx.content.dungeons.dungeons.find(d => d.tiers.some(t => t.equips))!;
    const tier = def.tiers.findIndex(t => t.equips) + 1;
    let s: PlayerState = {
      ...withItems(fresh, { [def.ticket]: 5, vip_exp: 100 }),
      campaign: { ...fresh.campaign, cleared: 300 }, dungeons: { ...fresh.dungeons, [def.id]: { topTier: tier } }
    };
    const plain = mustOk(s, { kind: 'dungeon_sweep', dungeon: def.id, tier, count: 2 }, ctx);
    const dropped = (plain.result.equips ?? []).map(id => plain.state.equipment[id]!.rarity);
    expect(dropped.length).toBeGreaterThan(0);
    s = mustOk(s, { kind: 'equip_auto_dismantle', rarities: [...new Set(dropped)] }, ctx).state;
    const auto = mustOk(s, { kind: 'dungeon_sweep', dungeon: def.id, tier, count: 2 }, ctx);
    expect(auto.result.equips ?? []).toHaveLength(0);
    expect(auto.result.meta?.['autoDismantled']).toBe(dropped.length);
    expect(auto.result.reward.some(r => r.item === DUST_ITEM)).toBe(true);
    expect(Object.keys(auto.state.equipment).length).toBe(Object.keys(s.equipment).length);
  });

  it('phẩm lạ thì từ chối; rỗng là tắt', () => {
    expect(mustFail(fresh, { kind: 'equip_auto_dismantle', rarities: ['la' as EquipRarity] }, ctx)).toMatch(/không hợp lệ/);
    const on = mustOk(fresh, { kind: 'equip_auto_dismantle', rarities: ['common'] }, ctx).state;
    const off = mustOk(on, { kind: 'equip_auto_dismantle', rarities: [] }, ctx).state;
    expect(off.equipBag.auto).toBeUndefined();
  });
});
